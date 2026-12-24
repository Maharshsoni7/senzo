import { env } from 'cloudflare:workers';
import { and, count, eq, sum } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import type { Bindings } from '../../env';
import { ledgerAccounts, ledgerEntries, payments, refunds } from '../../db/schema';
import { hmacSha256Hex } from '../../lib/crypto';
import { slotStartsAt } from '../../lib/time';
import { FAKE_KEYS } from '../../vendors/razorpay';
import { declineIfUnanswered } from '../bookings/timers';
import { sendPendingRefunds } from './refunds';

const db = createDb(env.DB);
const app = createApp();
// Timer Workflows have their own tests and can't run under the fake clock.
const timers = {
  create: vi.fn(async () => undefined),
  get: vi.fn(async () => ({ sendEvent: vi.fn(async () => undefined) })),
};
const testEnv = { ...env, BOOKING_TIMERS: timers } as unknown as Bindings;
const at = (ms: number) => vi.setSystemTime(ms);
const HOUR = 3_600_000;

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  userId: string,
  opts: { body?: unknown; key?: string; envOverride?: object } = {},
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await tokenFor(userId)}`,
  };
  if (opts.key) headers['Idempotency-Key'] = opts.key;
  const body = method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined;
  const res = await app.request(path, { method, headers, body }, opts.envOverride ?? testEnv);
  return { status: res.status, body: (await res.json()) as T };
}

let ids: SeedIds;
let n = 0;
const key = () => `refund-key-${String(++n).padStart(4, '0')}`;

/** Checkout + fake Razorpay payment + verify, at the current fake time. */
async function paidBooking(date: string) {
  const c = await call<{ bookingId: string; razorpayOrderId: string }>(
    'POST',
    '/v1/bookings',
    ids.users.rahul,
    {
      key: key(),
      body: {
        menuId: ids.menus.gujaratiClassic,
        guests: 6,
        date,
        slot: 'dinner',
        addressId: ids.addresses.rahulHome,
      },
    },
  );
  expect(c.status).toBe(201);
  const sdk = await call(
    'POST',
    `/v1/dev/razorpay/orders/${c.body.razorpayOrderId}/pay`,
    ids.users.rahul,
  );
  await call('POST', `/v1/bookings/${c.body.bookingId}/payment/verify`, ids.users.rahul, {
    body: sdk.body,
  });
  return c.body.bookingId;
}

const cancel = (bookingId: string, k = key(), envOverride?: object) =>
  call<{ booking: { state: string }; refund: { totalPaise: number } }>(
    'POST',
    `/v1/bookings/${bookingId}/cancel`,
    ids.users.rahul,
    { key: k, body: {}, envOverride },
  );

const refundRows = (bookingId: string) =>
  db.select().from(refunds).where(eq(refunds.bookingId, bookingId));
const ledgerSum = async (bookingId: string) =>
  Number(
    (
      await db
        .select({ total: sum(ledgerEntries.amountPaise) })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.bookingId, bookingId))
        .get()
    )?.total ?? 0,
  );
const chefPayable = async (bookingId: string) =>
  Number(
    (
      await db
        .select({ total: sum(ledgerEntries.amountPaise) })
        .from(ledgerEntries)
        .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
        .where(and(eq(ledgerEntries.bookingId, bookingId), eq(ledgerAccounts.kind, 'chef_payable')))
        .get()
    )?.total ?? 0,
  );
const paymentStatus = async (bookingId: string) =>
  (await db.select().from(payments).where(eq(payments.bookingId, bookingId)).get())?.status;

const BOOKED_AT = Date.parse('2026-11-22T06:00:00Z');
const dinner = (date: string) => slotStartsAt(date, 'dinner');

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(BOOKED_AT);
  ({ ids } = await seed(db));
});
afterEach(() => {
  vi.restoreAllMocks();
  at(BOOKED_AT);
});
afterAll(() => vi.useRealTimers());

describe('guest cancels a paid booking', () => {
  it('more than 48 h before: everything back, fees included, sent to Razorpay once', async () => {
    const id = await paidBooking('2026-12-26');
    const k = key();
    const res = await cancel(id, k);
    expect(res.status).toBe(200);
    expect(res.body.refund.totalPaise).toBe(1_107_200);

    const [row] = await refundRows(id);
    expect(row).toMatchObject({ amountPaise: 1_107_200, reason: 'guest', status: 'pending' });
    expect(row!.razorpayRefundId).toBe(`rfnd_fake_${row!.id}`);
    expect(await paymentStatus(id)).toBe('refunded');
    expect(await ledgerSum(id)).toBe(0);
    expect(await chefPayable(id)).toBe(0);

    await cancel(id, k);
    expect(await refundRows(id)).toHaveLength(1);
  });

  it('between 24 and 48 h: half the menu back, fees kept, chef keeps half', async () => {
    const id = await paidBooking('2026-12-27');
    at(dinner('2026-12-27') - 30 * HOUR);
    expect((await cancel(id)).body.refund.totalPaise).toBe(540_000);

    const [row] = await refundRows(id);
    expect(row).toMatchObject({ amountPaise: 540_000 });
    expect(await paymentStatus(id)).toBe('captured');
    expect(await chefPayable(id)).toBe(-539_500);
    expect(await ledgerSum(id)).toBe(0);
  });

  it('under 24 h: nothing back and the chef keeps the full share', async () => {
    const id = await paidBooking('2027-01-01');
    at(dinner('2027-01-01') - 5 * HOUR);
    expect((await cancel(id)).body.refund.totalPaise).toBe(0);
    expect(await refundRows(id)).toHaveLength(0);
    expect(await chefPayable(id)).toBe(-1_079_000);
  });

  it('an unpaid (seeded) booking cancels with no refund or ledger lines', async () => {
    const before = await db
      .select({ n: count() })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.bookingId, ids.bookings.sz1051))
      .get();
    expect((await cancel(ids.bookings.sz1051)).status).toBe(200);
    expect(await refundRows(ids.bookings.sz1051)).toHaveLength(0);
    const after = await db
      .select({ n: count() })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.bookingId, ids.bookings.sz1051))
      .get();
    expect(after?.n).toBe(before?.n);
  });
});

describe('chef declines or never answers', () => {
  it('decline: full refund', async () => {
    const id = await paidBooking('2027-01-02');
    const res = await call('POST', `/v1/partner/bookings/${id}/decline`, ids.users.ananya, {
      body: { reason: 'Away that weekend' },
    });
    expect(res.status).toBe(200);
    const [row] = await refundRows(id);
    expect(row).toMatchObject({ amountPaise: 1_107_200, reason: 'chef_declined' });
    expect(row!.razorpayRefundId).not.toBeNull();
    expect(await ledgerSum(id)).toBe(0);
  });

  it('2 h with no answer: declined and refunded in full, once', async () => {
    const id = await paidBooking('2027-01-03');
    expect(await declineIfUnanswered(testEnv, db, id, BOOKED_AT + 2 * HOUR)).toBe('declined');
    expect(await declineIfUnanswered(testEnv, db, id, BOOKED_AT + 2 * HOUR)).toBe('declined');
    const rows = await refundRows(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amountPaise: 1_107_200 });
    expect(await ledgerSum(id)).toBe(0);
  });
});

describe('when Razorpay is down', () => {
  it('cancels anyway, and the cron sweep sends the refund later', async () => {
    const id = await paidBooking('2027-01-07');
    const withKeys = {
      ...testEnv,
      RAZORPAY_KEY_ID: 'rzp_test_x',
      RAZORPAY_KEY_SECRET: FAKE_KEYS.keySecret,
      RAZORPAY_WEBHOOK_SECRET: FAKE_KEYS.webhookSecret,
    };
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    expect((await cancel(id, key(), withKeys)).body.booking.state).toBe('cancelled');
    const [waiting] = await refundRows(id);
    expect(waiting!.razorpayRefundId).toBeNull();

    vi.restoreAllMocks();
    expect(await sendPendingRefunds(testEnv, db)).toBeGreaterThanOrEqual(1);
    const [sent] = await refundRows(id);
    expect(sent!.razorpayRefundId).toBe(`rfnd_fake_${sent!.id}`);
  });

  it('marks a refund failed when Razorpay reports it', async () => {
    const id = await paidBooking('2027-01-08');
    await cancel(id);
    const [row] = await refundRows(id);
    const raw = JSON.stringify({
      event: 'refund.failed',
      payload: {
        refund: { entity: { id: row!.razorpayRefundId, payment_id: 'pay_x', amount: 1 } },
      },
    });
    const res = await app.request(
      '/webhooks/razorpay',
      {
        method: 'POST',
        headers: {
          'X-Razorpay-Signature': await hmacSha256Hex(FAKE_KEYS.webhookSecret, raw),
          'X-Razorpay-Event-Id': `evt_rf_${row!.id}`,
        },
        body: raw,
      },
      testEnv,
    );
    expect(res.status).toBe(200);
    expect((await refundRows(id))[0]!.status).toBe('failed');
  });
});
