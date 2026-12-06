import { env } from 'cloudflare:workers';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { buildData } from '../../../seed/data';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { availability, bookings } from '../../db/schema';
import { slotStartsAt } from '../../lib/time';
import { slotStatus } from './rules';
import { assertSlotOpen, chefMonth, setDay } from './service';

const db = createDb(env.DB);
const app = createApp();
// 1 Dec 2026 IST, before any December slot.
const NOW = Date.parse('2026-11-30T18:30:00Z');
const day = <T extends { date: string }>(days: T[], date: string) =>
  days.find((d) => d.date === date)!;

let ids: SeedIds;

beforeAll(async () => {
  ({ ids } = await seed(db));
  const template = buildData(ids).bookings.find((b) => b.code === 'SZ-1048')!;
  await db.insert(bookings).values([
    {
      ...template,
      id: 'bk_av_1',
      code: 'SZ-AV1',
      date: '2026-12-05',
      slot: 'dinner',
      state: 'confirmed',
    },
    {
      ...template,
      id: 'bk_av_2',
      code: 'SZ-AV2',
      date: '2026-12-06',
      slot: 'dinner',
      state: 'cancelled',
    },
  ]);
  await db.insert(availability).values([
    { chefId: ids.chefs.ananya, date: '2026-12-07', slot: 'dinner', state: 'open' },
    { chefId: ids.chefs.ananya, date: '2026-12-10', slot: 'lunch', state: 'off' },
  ]);
});

describe('chefMonth', () => {
  it('follows the weekly pattern: Ananya cooks Thursday to Sunday', async () => {
    const { days } = await chefMonth(db, ids.chefs.ananya, '2026-12', NOW);
    expect(days).toHaveLength(31);
    expect(day(days, '2026-12-03').open).toBe(true); // Thursday
    expect(day(days, '2026-12-08')).toMatchObject({
      open: false,
      slots: { lunch: 'off', dinner: 'off', late: 'off' },
    }); // Tuesday
  });

  it('marks active bookings as booked and ignores cancelled ones', async () => {
    const { days } = await chefMonth(db, ids.chefs.ananya, '2026-12', NOW);
    expect(day(days, '2026-12-05').slots.dinner).toBe('booked');
    expect(day(days, '2026-12-06').slots.dinner).toBe('open');
  });

  it('applies the chef’s one-off choices over the weekly pattern', async () => {
    const { days } = await chefMonth(db, ids.chefs.ananya, '2026-12', NOW);
    expect(day(days, '2026-12-07').slots).toEqual({ lunch: 'off', dinner: 'open', late: 'off' }); // Monday
    expect(day(days, '2026-12-10').slots.lunch).toBe('off'); // Thursday
  });

  it('closes slots that have started', () => {
    const inputs = {
      chefLive: true,
      weekly: new Map([[6, ['dinner' as const]]]),
      overrides: new Map(),
      busy: new Set<string>(),
    };
    const start = slotStartsAt('2026-12-05', 'dinner');
    expect(slotStatus('2026-12-05', 'dinner', { ...inputs, now: start - 1 })).toBe('open');
    expect(slotStatus('2026-12-05', 'dinner', { ...inputs, now: start })).toBe('off');
    expect(slotStatus('2026-12-05', 'dinner', { ...inputs, chefLive: false, now: 0 })).toBe('off');
  });
});

describe('assertSlotOpen', () => {
  it('says why a slot can’t be booked', async () => {
    await expect(
      assertSlotOpen(db, ids.chefs.ananya, '2026-12-05', 'dinner', NOW),
    ).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    });
    await expect(
      assertSlotOpen(db, ids.chefs.ananya, '2026-12-08', 'dinner', NOW),
    ).rejects.toMatchObject({
      code: 'SLOT_UNAVAILABLE',
    });
    await expect(
      assertSlotOpen(db, ids.chefs.ananya, '2026-12-12', 'dinner', NOW),
    ).resolves.toBeUndefined();
  });
});

describe('GET /v1/chefs/:id/availability', () => {
  it('returns the month and validates the query', async () => {
    const ok = await app.request(
      `/v1/chefs/${ids.chefs.ananya}/availability?month=2027-01`,
      {},
      env,
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { days: unknown[] }).days).toHaveLength(31);

    expect(
      (await app.request(`/v1/chefs/${ids.chefs.ananya}/availability?month=2027-13`, {}, env))
        .status,
    ).toBe(400);
    expect((await app.request('/v1/chefs/nobody/availability?month=2027-01', {}, env)).status).toBe(
      404,
    );
  });
});

describe('setDay (C10)', () => {
  const slots = async (date: string) =>
    day((await chefMonth(db, ids.chefs.ananya, date.slice(0, 7), NOW)).days, date).slots;

  it('switches a cooking day off, then back to the weekly pattern', async () => {
    await setDay(db, ids.chefs.ananya, '2026-12-17', false, NOW);
    expect(await slots('2026-12-17')).toEqual({ lunch: 'off', dinner: 'off', late: 'off' });
    await setDay(db, ids.chefs.ananya, '2026-12-17', true, NOW);
    expect(await slots('2026-12-17')).toEqual({ lunch: 'open', dinner: 'open', late: 'open' });
  });

  it('opens lunch and dinner on a day the chef usually has off', async () => {
    const month = await setDay(db, ids.chefs.ananya, '2026-12-14', true, NOW);
    expect(day(month.days, '2026-12-14').slots).toEqual({
      lunch: 'open',
      dinner: 'open',
      late: 'off',
    });
  });

  it('locks a day with a booking', async () => {
    await expect(setDay(db, ids.chefs.ananya, '2026-12-05', false, NOW)).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    });
  });

  it('refuses past dates and dates more than 90 days ahead', async () => {
    for (const date of ['2026-11-30', '2027-03-15']) {
      await expect(setDay(db, ids.chefs.ananya, date, false, NOW)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    }
  });

  it("leaves other chefs' days alone", async () => {
    await setDay(db, ids.chefs.ananya, '2026-12-18', false, NOW);
    const meera = await chefMonth(db, ids.chefs.meera, '2026-12', NOW);
    expect(day(meera.days, '2026-12-18').open).toBe(true);
  });
});

describe('/v1/partner/availability', () => {
  const token = (userId: string) =>
    sign(
      { sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 },
      env.JWT_SECRET,
      'HS256',
    );
  const istToday = (offsetDays: number) =>
    new Date(Date.now() + 5.5 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

  it('is for chefs only', async () => {
    const auth = { Authorization: `Bearer ${await token(ids.users.rahul)}` };
    const res = await app.request('/v1/partner/availability?month=2026-12', { headers: auth }, env);
    expect(res.status).toBe(403);
  });

  it('switches a day off and the public calendar shows it', async () => {
    const date = istToday(20);
    const headers = {
      Authorization: `Bearer ${await token(ids.users.ananya)}`,
      'Content-Type': 'application/json',
    };
    const put = await app.request(
      '/v1/partner/availability',
      { method: 'PUT', headers, body: JSON.stringify({ date, open: false }) },
      env,
    );
    expect(put.status).toBe(200);
    const mine = (await put.json()) as { days: { date: string; open: boolean }[] };
    expect(day(mine.days, date).open).toBe(false);

    const pub = await app.request(
      `/v1/chefs/${ids.chefs.ananya}/availability?month=${date.slice(0, 7)}`,
      {},
      env,
    );
    const days = ((await pub.json()) as { days: { date: string; open: boolean }[] }).days;
    expect(day(days, date).open).toBe(false);
  });
});
