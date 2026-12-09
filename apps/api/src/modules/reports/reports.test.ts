import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { bookings, outboxEvents, reports, sosEvents } from '../../db/schema';

const db = createDb(env.DB);
const app = createApp();
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function post<T = { code?: string; detail?: string }>(
  path: string,
  userId: string,
  body: unknown,
) {
  const res = await app.request(
    path,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await tokenFor(userId)}`,
      },
      body: JSON.stringify(body),
    },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}

type Reported = { code: string; booking: { state: string } };
let ids: SeedIds;
const report = (bookingId: string, userId: string, body: unknown = { category: 'food' }) =>
  post<Reported & { code: string; detail?: string }>(
    `/v1/bookings/${bookingId}/reports`,
    userId,
    body,
  );

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-12-19T15:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('POST /v1/bookings/:id/reports (G19)', () => {
  it("is only for the guest's own job, while it runs or just after", async () => {
    expect((await report(ids.bookings.sz1051, ids.users.krupa)).status).toBe(404);
    // SZ-1051 is confirmed: nothing to report yet.
    expect((await report(ids.bookings.sz1051, ids.users.rahul)).status).toBe(409);
    expect(
      (await report(ids.bookings.sz1051, ids.users.rahul, { category: 'cooking' })).status,
    ).toBe(400);
  });

  it('opens an SR- ticket and puts the job on hold', async () => {
    await db
      .update(bookings)
      .set({ state: 'in_progress', startedAt: Date.parse('2026-12-19T12:30:00Z') })
      .where(eq(bookings.id, ids.bookings.sz1051));

    const res = await report(ids.bookings.sz1051, ids.users.rahul, {
      category: 'cash_request',
      details: 'Chef asked for extra cash',
    });
    expect(res.status).toBe(201);
    expect(res.body.code).toBe('SR-2001');
    expect(res.body.booking.state).toBe('disputed');

    const saved = await db.select().from(reports).where(eq(reports.bookingId, ids.bookings.sz1051));
    expect(saved).toMatchObject([
      { code: 'SR-2001', category: 'cash_request', status: 'open', reporterId: ids.users.rahul },
    ]);
    const types = (await db.select({ t: outboxEvents.type }).from(outboxEvents)).map((e) => e.t);
    expect(types).toContain('booking.disputed');

    expect((await report(ids.bookings.sz1051, ids.users.rahul)).status).toBe(409);
  });

  it('numbers tickets in order and closes 24 h after the job', async () => {
    const completedAt = Date.parse('2026-11-07T18:00:00Z');
    await db
      .update(bookings)
      .set({ state: 'completed', completedAt })
      .where(eq(bookings.id, ids.bookings.sz1042));

    at('2026-11-08T18:00:01Z');
    const late = await report(ids.bookings.sz1042, ids.users.rahul);
    expect(late.body.code).toBe('POLICY_WINDOW_CLOSED');

    at('2026-11-08T17:59:59Z');
    expect((await report(ids.bookings.sz1042, ids.users.rahul)).body.code).toBe('SR-2002');
  });
});

describe('POST /v1/bookings/:id/sos (G19)', () => {
  it('alerts support with or without a location', async () => {
    at('2026-12-19T15:00:00Z');
    const withLocation = await post(`/v1/bookings/${ids.bookings.sz1051}/sos`, ids.users.rahul, {
      lat: 23.012,
      lng: 72.511,
    });
    expect(withLocation.status).toBe(201);
    expect(
      (await post(`/v1/bookings/${ids.bookings.sz1051}/sos`, ids.users.rahul, {})).status,
    ).toBe(201);

    const rows = await db
      .select()
      .from(sosEvents)
      .where(eq(sosEvents.bookingId, ids.bookings.sz1051));
    expect(rows.map((r) => r.lat)).toEqual(expect.arrayContaining([23.012, null]));
    const types = (await db.select({ t: outboxEvents.type }).from(outboxEvents)).map((e) => e.t);
    expect(types.filter((t) => t === 'sos.raised')).toHaveLength(2);
  });

  it('needs a job that is on', async () => {
    expect(
      (await post(`/v1/bookings/${ids.bookings.sz1050}/sos`, ids.users.rahul, {})).status,
    ).toBe(409);
    expect(
      (await post(`/v1/bookings/${ids.bookings.sz1051}/sos`, ids.users.krupa, {})).status,
    ).toBe(404);
  });
});
