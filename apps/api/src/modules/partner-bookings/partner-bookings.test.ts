import { env } from 'cloudflare:workers';
import { and, eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { buildData } from '../../../seed/data';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { bookingEvents, bookings, chefs, jobChecks, jobOtps } from '../../db/schema';
import { addressUnlocked, noShowFrom, partnerScopeOf } from './service';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  userId?: string,
  body?: unknown,
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  const res = await app.request(
    path,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}
const ananya = (method: 'GET' | 'POST', path: string, body?: unknown) =>
  call<Detail>(method, `/v1/partner/bookings${path}`, ids.users.ananya, body);

type Detail = {
  code: string;
  state: string;
  subStatus: string | null;
  guestName: string;
  acceptBy: string | null;
  earningsPaise: number;
  foodProfile: { allergies: string[]; jainCount: number | null };
  address: { unlocked: boolean; area: string; line1: string | null; lat: number | null };
  detail?: string;
};
type List = { items: Detail[]; nextCursor: string | null };
type GuestBooking = { otp: { kind: string; code: string } | null; state: string };

const guestOtp = async (bookingId: string, guest: string) =>
  (await call<GuestBooking>('GET', `/v1/bookings/${bookingId}`, guest)).body.otp!.code;
const wrong = (code: string) => (code === '0000' ? '1111' : '0000');
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

// Rahul's home (seed) and a point ~10 km away.
const RAHUL_HOME = { lat: 23.012, lng: 72.511 };
const FAR = { lat: 23.1, lng: 72.55 };

let ids: SeedIds;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-11-22T06:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('access', () => {
  it('needs a signed-in chef', async () => {
    expect((await call('GET', '/v1/partner/bookings')).status).toBe(401);
    expect((await call('GET', '/v1/partner/bookings', ids.users.rahul)).status).toBe(403);
  });

  it("is 404 for another chef's booking", async () => {
    expect(
      (await call('GET', `/v1/partner/bookings/${ids.bookings.sz1052}`, ids.users.rohan)).status,
    ).toBe(404);
  });
});

describe('requests (C04, C05)', () => {
  it('lists requests by answer deadline, with earnings and the guest’s short name', async () => {
    const { status, body } = await call<List>(
      'GET',
      '/v1/partner/bookings?scope=requests',
      ids.users.ananya,
    );
    expect(status).toBe(200);
    expect(body.items.map((b) => b.code)).toEqual(['SZ-1048', 'SZ-1052']);
    expect(body.items[1]).toMatchObject({
      guestName: 'Krupa S.',
      acceptBy: '2026-11-22T06:01:00.000Z',
      earningsPaise: 1_185_120,
    });
  });

  it('shows allergies and the area, but not the street, before accepting', async () => {
    const { body } = await ananya('GET', `/${ids.bookings.sz1052}`);
    expect(body.foodProfile).toMatchObject({ allergies: ['peanut'], jainCount: 4 });
    expect(body.address).toMatchObject({
      unlocked: false,
      area: 'Satellite',
      line1: null,
      lat: null,
    });
  });

  it('needs the allergy tick, and a live profile, to accept', async () => {
    expect((await ananya('POST', `/${ids.bookings.sz1052}/accept`, {})).status).toBe(400);
    await db.update(chefs).set({ status: 'paused' }).where(eq(chefs.id, ids.chefs.ananya));
    expect(
      (await ananya('POST', `/${ids.bookings.sz1052}/accept`, { allergiesAck: true })).status,
    ).toBe(403);
    await db.update(chefs).set({ status: 'live' }).where(eq(chefs.id, ids.chefs.ananya));
  });

  it('accepting unlocks the address and gives the guest a start code', async () => {
    const { status, body } = await ananya('POST', `/${ids.bookings.sz1052}/accept`, {
      allergiesAck: true,
    });
    expect(status).toBe(200);
    expect(body.state).toBe('confirmed');
    expect(body.address).toMatchObject({ unlocked: true, line1: 'Satellite' });
    const row = await db
      .select()
      .from(jobOtps)
      .where(and(eq(jobOtps.bookingId, ids.bookings.sz1052), eq(jobOtps.kind, 'start')))
      .get();
    expect(row?.codeHash).toBeTruthy();
    expect(row?.codeHash).not.toContain(await guestOtp(ids.bookings.sz1052, ids.users.krupa));
  });

  it('declines once; a second answer is a conflict', async () => {
    expect(
      (await ananya('POST', `/${ids.bookings.sz1048}/decline`, { reason: 'Away' })).body.state,
    ).toBe('declined');
    expect(
      (await ananya('POST', `/${ids.bookings.sz1048}/accept`, { allergiesAck: true })).status,
    ).toBe(409);
  });
});

describe('the job (C13, C06, C07, C08) on SZ-1051, dinner 19 Dec, arrive by 5:30 PM IST', () => {
  it('"on my way" opens 4 hours before arrival', async () => {
    at('2026-12-19T07:00:00Z');
    expect(
      (await ananya('POST', `/${ids.bookings.sz1051}/on-my-way`, { etaMinutes: 30 })).status,
    ).toBe(409);
    at('2026-12-19T11:00:00Z');
    const { body } = await ananya('POST', `/${ids.bookings.sz1051}/on-my-way`, { etaMinutes: 30 });
    expect(body.subStatus).toBe('on_the_way');
  });

  it('the start code works from 1 hour before arrival', async () => {
    at('2026-12-19T10:30:00Z');
    const code = await guestOtp(ids.bookings.sz1051, ids.users.rahul);
    const early = await ananya('POST', `/${ids.bookings.sz1051}/start`, {
      otp: code,
      ...RAHUL_HOME,
    });
    expect(early.status).toBe(422);
    expect(early.body.detail).toMatch(/works from 4:30/);
  });

  it('counts a wrong code, then starts with the right one and records the distance', async () => {
    at('2026-12-19T11:50:00Z');
    const code = await guestOtp(ids.bookings.sz1051, ids.users.rahul);
    const miss = await ananya('POST', `/${ids.bookings.sz1051}/start`, {
      otp: wrong(code),
      ...RAHUL_HOME,
    });
    expect(miss.status).toBe(422);
    expect(miss.body.detail).toBe('Wrong code. 4 tries left');

    const ok = await ananya('POST', `/${ids.bookings.sz1051}/start`, { otp: code, ...FAR });
    expect(ok.status).toBe(200);
    expect(ok.body.state).toBe('in_progress');
    const check = await db
      .select()
      .from(jobChecks)
      .where(eq(jobChecks.bookingId, ids.bookings.sz1051))
      .get();
    expect(check?.distanceM).toBeGreaterThan(300);
  });

  it('"done" creates the finish code; the right code completes the job', async () => {
    at('2026-12-19T15:30:00Z');
    expect((await ananya('POST', `/${ids.bookings.sz1051}/finish`, { otp: '1234' })).status).toBe(
      409,
    );

    const done = await ananya('POST', `/${ids.bookings.sz1051}/done`);
    expect(done.body.subStatus).toBe('awaiting_finish');
    const code = await guestOtp(ids.bookings.sz1051, ids.users.rahul);
    expect(
      (await call<GuestBooking>('GET', `/v1/bookings/${ids.bookings.sz1051}`, ids.users.rahul)).body
        .otp,
    ).toMatchObject({ kind: 'finish' });

    expect(
      (await ananya('POST', `/${ids.bookings.sz1051}/finish`, { otp: wrong(code) })).status,
    ).toBe(422);
    const finished = await ananya('POST', `/${ids.bookings.sz1051}/finish`, { otp: code });
    expect(finished.body.state).toBe('completed');
    expect(
      (await call<GuestBooking>('GET', `/v1/bookings/${ids.bookings.sz1051}`, ids.users.rahul)).body
        .otp,
    ).toBeNull();
  });

  it('hides the street again 24 hours after the job', async () => {
    at('2026-12-20T15:00:00Z');
    expect((await ananya('GET', `/${ids.bookings.sz1051}`)).body.address.unlocked).toBe(true);
    at('2026-12-20T16:00:00Z');
    expect((await ananya('GET', `/${ids.bookings.sz1051}`)).body.address).toMatchObject({
      unlocked: false,
      line1: null,
    });
  });
});

describe('start code lock (SZ-1052, lunch 20 Dec)', () => {
  it('locks after 5 wrong codes, even for the right one', async () => {
    at('2026-12-20T05:00:00Z');
    const code = await guestOtp(ids.bookings.sz1052, ids.users.krupa);
    const body = { otp: wrong(code), lat: 23.03, lng: 72.52 };
    for (let i = 0; i < 4; i++)
      expect((await ananya('POST', `/${ids.bookings.sz1052}/start`, body)).status).toBe(422);
    expect((await ananya('POST', `/${ids.bookings.sz1052}/start`, body)).status).toBe(423);
    expect(
      (await ananya('POST', `/${ids.bookings.sz1052}/start`, { ...body, otp: code })).status,
    ).toBe(423);
  });
});

describe('guest not responding (C14) on SZ-1052, arrive by 10:30 AM IST', () => {
  type Door = Detail & { atDoorAt: string | null; noShowFrom: string | null };
  const door = (body?: unknown) =>
    call<Door>(
      'POST',
      `/v1/partner/bookings/${ids.bookings.sz1052}/door-log`,
      ids.users.ananya,
      body,
    );
  const noShow = () =>
    call<Door>('POST', `/v1/partner/bookings/${ids.bookings.sz1052}/no-show`, ids.users.ananya);
  let shareBefore: number;

  it('needs the door logged before a no-show', async () => {
    at('2026-12-20T05:40:00Z');
    shareBefore = (await ananya('GET', `/${ids.bookings.sz1052}`)).body.earningsPaise;
    const res = await noShow();
    expect(res.status).toBe(409);
    expect(res.body.detail).toMatch(/at the door/);
  });

  it('logs the door only in the job window, with a location, and only once', async () => {
    at('2026-12-20T03:00:00Z');
    expect((await door({ lat: 23.03, lng: 72.52 })).status).toBe(409);
    at('2026-12-20T04:30:00Z');
    expect((await door({})).status).toBe(400);
    expect(
      (
        await call(
          'POST',
          `/v1/partner/bookings/${ids.bookings.sz1052}/door-log`,
          ids.users.rohan,
          {
            lat: 23.03,
            lng: 72.52,
          },
        )
      ).status,
    ).toBe(404);

    const first = await door({ lat: 23.03, lng: 72.52 });
    expect(first.status).toBe(200);
    expect(first.body.atDoorAt).toBe('2026-12-20T04:30:00.000Z');
    // Early at the door: the wait counts from the 5:00 UTC arrival time.
    expect(first.body.noShowFrom).toBe('2026-12-20T05:30:00.000Z');

    at('2026-12-20T04:45:00Z');
    expect((await door({ lat: 23.03, lng: 72.52 })).body.atDoorAt).toBe('2026-12-20T04:30:00.000Z');
  });

  it('marks the no-show after 30 minutes; the chef keeps half their earnings', async () => {
    at('2026-12-20T05:29:59Z');
    expect((await noShow()).status).toBe(409);

    at('2026-12-20T05:30:00Z');
    const res = await noShow();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ state: 'no_show', noShowFrom: null });
    expect(res.body.earningsPaise).toBe(shareBefore / 2);
    expect(
      (await call<GuestBooking>('GET', `/v1/bookings/${ids.bookings.sz1052}`, ids.users.krupa)).body
        .state,
    ).toBe('no_show');
  });

  it('refuses a second no-show or door log', async () => {
    expect((await noShow()).status).toBe(409);
    expect((await door({ lat: 23.03, lng: 72.52 })).status).toBe(409);
  });
});

describe('rules', () => {
  it('counts the no-show wait from the arrival time or a later door log', () => {
    const job = { date: '2026-12-20', slot: 'lunch' as const };
    const arrival = Date.parse('2026-12-20T05:00:00Z');
    const half = 30 * 60_000;
    expect(noShowFrom(job, null)).toBeNull();
    expect(noShowFrom(job, arrival - 600_000)).toBe(arrival + half);
    expect(noShowFrom(job, arrival + 600_000)).toBe(arrival + 600_000 + half);
  });

  const base = { acceptedAt: 1, completedAt: null, date: '2026-12-19', slot: 'dinner' as const };
  const serving = Date.parse('2026-12-19T14:00:00Z');
  const day = 86_400_000;

  it('unlocks the address only after accepting and until 24 h after the job', () => {
    expect(addressUnlocked({ ...base, acceptedAt: null, state: 'requested' }, serving)).toBe(false);
    expect(addressUnlocked({ ...base, state: 'confirmed' }, serving)).toBe(true);
    expect(addressUnlocked({ ...base, state: 'cancelled' }, serving)).toBe(false);
    expect(
      addressUnlocked({ ...base, state: 'completed', completedAt: serving }, serving + day - 1),
    ).toBe(true);
    expect(
      addressUnlocked({ ...base, state: 'completed', completedAt: serving }, serving + day),
    ).toBe(false);
  });

  it('sorts bookings into the C04 tabs', () => {
    expect(partnerScopeOf('requested')).toBe('requests');
    expect(partnerScopeOf('in_progress')).toBe('upcoming');
    expect(partnerScopeOf('paid_out')).toBe('past');
  });
});

describe('past jobs (C16)', () => {
  type Past = Detail & { tipPaise: number; guestStars: number | null; outcome: string | null };
  const past = async (query = '') =>
    (
      await call<{ items: Past[] }>(
        'GET',
        `/v1/partner/bookings?scope=past${query}`,
        ids.users.ananya,
      )
    ).body.items;
  const slotStart = Date.parse('2027-01-10T13:30:00Z');

  beforeAll(async () => {
    const template = buildData(ids).bookings.find((b) => b.code === 'SZ-1042')!;
    const cancelled = [
      ['SZ-C1', 'guest', 30],
      ['SZ-C2', 'guest', 72],
      ['SZ-C3', 'chef', 30],
    ] as const;
    for (const [code, by, hoursBefore] of cancelled) {
      const [row] = await db
        .insert(bookings)
        .values({
          ...template,
          id: undefined,
          code,
          date: '2027-01-10',
          slot: 'dinner',
          state: 'cancelled',
          cancelledBy: by,
        })
        .returning();
      await db.insert(bookingEvents).values({
        bookingId: row!.id,
        fromState: 'confirmed',
        toState: 'cancelled',
        actor: by,
        at: slotStart - hoursBefore * 3_600_000,
      });
    }
  });

  it('shows rating, tip and earnings for a finished job', async () => {
    const sz1042 = (await past()).find((b) => b.code === 'SZ-1042')!;
    expect(sz1042).toMatchObject({
      outcome: 'completed',
      guestStars: 5,
      tipPaise: 20_000,
      earningsPaise: 888_840,
    });
  });

  it('pays the chef by the guest cancellation window, nothing when the chef cancels', async () => {
    const byCode = new Map((await past()).map((b) => [b.code, b.earningsPaise]));
    expect(byCode.get('SZ-C1')).toBe(444_420);
    expect(byCode.get('SZ-C2')).toBe(0);
    expect(byCode.get('SZ-C3')).toBe(0);
  });

  it('filters by outcome before paging', async () => {
    const cancelled = await past('&outcome=cancelled');
    expect(cancelled.every((b) => b.outcome === 'cancelled')).toBe(true);
    expect(cancelled.map((b) => b.code)).toEqual(
      expect.arrayContaining(['SZ-C1', 'SZ-C2', 'SZ-C3', 'SZ-1048']),
    );
    expect((await past('&outcome=completed')).map((b) => b.code)).toContain('SZ-1042');
    expect((await past('&outcome=no_show')).map((b) => b.code)).toEqual(['SZ-1052']);
    expect((await past('&outcome=completed&limit=1')).length).toBe(1);
  });

  it('leaves outcome empty outside past jobs', async () => {
    const { body } = await call<{ items: Past[] }>(
      'GET',
      '/v1/partner/bookings?scope=upcoming',
      ids.users.ananya,
    );
    expect(body.items.every((b) => b.outcome === null)).toBe(true);
  });
});

describe('GET /v1/partner/me', () => {
  it("returns the chef's name, look and stats", async () => {
    const { status, body } = await call('GET', '/v1/partner/me', ids.users.ananya);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      id: ids.chefs.ananya,
      displayName: 'Ananya Mehta',
      ratingAvg: 4.9,
      jobsDone: 212,
      figure: { apron: '#B8361F' },
    });
  });

  it('is only for chefs', async () => {
    expect((await call('GET', '/v1/partner/me')).status).toBe(401);
    expect((await call('GET', '/v1/partner/me', ids.users.rahul)).status).toBe(403);
  });
});
