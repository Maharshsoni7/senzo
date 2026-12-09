import { env } from 'cloudflare:workers';
import { and, eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { jobOtps, notifications } from '../../db/schema';
import { dispatchOutbox } from '../notifications/service';
import { jobOtpInsert, startWindow } from './otp';

const db = createDb(env.DB);
const app = createApp();
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = Detail>(
  method: 'GET' | 'POST',
  path: string,
  userId: string,
  body?: unknown,
) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await tokenFor(userId)}`,
  };
  const res = await app.request(
    path,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}

type Detail = {
  date: string;
  slot: string;
  code?: string;
  detail?: string;
  canReschedule?: boolean;
  reschedule: { date: string; slot: string; status: string; expiresAt: string } | null;
};

let ids: SeedIds;
const ask = (date: string, slot = 'dinner') =>
  call('POST', `/v1/bookings/${ids.bookings.sz1051}/reschedule`, ids.users.rahul, { date, slot });
const guestView = () => call('GET', `/v1/bookings/${ids.bookings.sz1051}`, ids.users.rahul);
const chef = (path: string, userId = ids.users.ananya) =>
  call('POST', `/v1/partner/bookings/${ids.bookings.sz1051}/reschedule/${path}`, userId);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-11-22T06:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('guest asks to move SZ-1051 (dinner 19 Dec; Ananya cooks Thu to Sun)', () => {
  it('is free only up to 48 hours before', async () => {
    at('2026-12-18T15:00:00Z');
    const late = await ask('2026-12-26');
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('POLICY_WINDOW_CLOSED');
    at('2026-11-22T06:00:00Z');
    expect((await guestView()).body).toMatchObject({ canReschedule: true, reschedule: null });
  });

  it('needs a different, future time the chef is free for', async () => {
    expect((await ask('2026-12-19')).status).toBe(400);
    expect((await ask('2026-11-01')).status).toBe(400);
    expect((await ask('2026-12-21')).body.code).toBe('SLOT_UNAVAILABLE');
    expect((await ask('2026-12-20', 'lunch')).body.code).toBe('SLOT_TAKEN');
  });

  it("can't move a booking the chef hasn't accepted", async () => {
    const res = await call(
      'POST',
      `/v1/bookings/${ids.bookings.sz1052}/reschedule`,
      ids.users.krupa,
      { date: '2026-12-26', slot: 'dinner' },
    );
    expect(res.body.code).toBe('INVALID_TRANSITION');
  });

  it('keeps the booking as it is while the chef has 2 hours to answer', async () => {
    const res = await ask('2026-12-26');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      date: '2026-12-19',
      reschedule: { date: '2026-12-26', status: 'pending', expiresAt: '2026-11-22T08:00:00.000Z' },
    });
    expect((await ask('2026-12-27')).body.code).toBe('STATE_CONFLICT');
  });
});

describe('the chef answers', () => {
  it("is only for the booking's chef", async () => {
    expect((await chef('accept', ids.users.rohan)).status).toBe(404);
  });

  it('expires after 2 hours; the guest can ask again', async () => {
    at('2026-11-22T08:00:00Z');
    expect((await chef('accept')).status).toBe(409);
    expect((await guestView()).body.reschedule?.status).toBe('expired');
    expect((await ask('2026-12-27')).status).toBe(200);
  });

  it('declining keeps the original time', async () => {
    const res = await chef('decline');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ date: '2026-12-19', reschedule: { status: 'declined' } });
  });

  it('accepting moves the booking and its start-code window, once', async () => {
    at('2026-11-22T08:10:00Z');
    const old = startWindow({ date: '2026-12-19', slot: 'dinner' });
    await (
      await jobOtpInsert(db, env.OTP_PEPPER, ids.bookings.sz1051, 'start', old)
    ).query;
    const asked = await ask('2026-12-26');
    expect(asked.body.detail ?? asked.status).toBe(200);
    const res = await chef('accept');
    expect(res.body.detail ?? res.status).toBe(200);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      date: '2026-12-26',
      slot: 'dinner',
      reschedule: { status: 'accepted' },
    });
    const start = await db
      .select()
      .from(jobOtps)
      .where(and(eq(jobOtps.bookingId, ids.bookings.sz1051), eq(jobOtps.kind, 'start')))
      .get();
    expect(start).toMatchObject(startWindow({ date: '2026-12-26', slot: 'dinner' }));

    expect((await guestView()).body.canReschedule).toBe(false);
    expect((await ask('2027-01-02')).body.code).toBe('POLICY_WINDOW_CLOSED');
    expect((await chef('accept')).status).toBe(409);
  });

  it('tells each side what happened', async () => {
    await dispatchOutbox(db);
    const titles = (await db.select({ t: notifications.title }).from(notifications)).map(
      (n) => n.t,
    );
    expect(titles).toEqual(
      expect.arrayContaining([
        'Rahul D. asks to move SZ-1051',
        "Ananya can't do the new time",
        'Ananya accepted your new time',
      ]),
    );
  });
});
