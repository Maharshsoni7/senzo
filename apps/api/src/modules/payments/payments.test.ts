import { env } from 'cloudflare:workers';
import { eq, sum } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { bookings, ledgerEntries, payments, refunds } from '../../db/schema';
import { hmacSha256Hex } from '../../lib/crypto';
import { FAKE_KEYS } from '../../vendors/razorpay';
import { PAYMENT_CAPTURED } from '../bookings/signals';
import { transition } from '../bookings/transition';

// Timer Workflows have their own tests and can't run under the fake clock.
const sendEvent = vi.fn(async () => undefined);
const timers = {
  create: vi.fn(async () => undefined),
  get: vi.fn(async () => ({ sendEvent })),
};
const testEnv = { ...env, BOOKING_TIMERS: timers };

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = { code?: string }>(
  method: 'GET' | 'POST',
  path: string,
  userId?: string,
  opts: { body?: unknown; key?: string } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  if (opts.key) headers['Idempotency-Key'] = opts.key;
  const body = method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined;
  const res = await app.request(path, { method, headers, body }, testEnv);
  return { status: res.status, headers: res.headers, body: (await res.json()) as T };
}

type Created = { bookingId: string; code: string; razorpayOrderId: string; amountPaise: number };
type Status = { state: string; paid: boolean };

let ids: SeedIds;
let keyN = 0;
const newKey = () => `test-key-${String(++keyN).padStart(4, '0')}`;

// Ananya cooks Thu–Sun; 26 and 27 Dec 2026 are free.
const order = (over: Record<string, unknown> = {}) => ({
  menuId: ids.menus.gujaratiClassic,
  guests: 6,
  date: '2026-12-26',
  slot: 'dinner',
  addressId: ids.addresses.rahulHome,
  ...over,
});

const checkout = (body = order(), key = newKey(), user = ids.users.rahul) =>
  call<Created>('POST', '/v1/bookings', user, { body, key });

async function webhook(payload: unknown, eventId: string, signature?: string) {
  const raw = JSON.stringify(payload);
  const res = await app.request(
    '/webhooks/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signature ?? (await hmacSha256Hex(FAKE_KEYS.webhookSecret, raw)),
        'X-Razorpay-Event-Id': eventId,
      },
      body: raw,
    },
    testEnv,
  );
  return res.status;
}

const captured = (c: Created, paymentId: string, fee = 26_130) => ({
  event: 'payment.captured',
  payload: {
    payment: {
      entity: {
        id: paymentId,
        order_id: c.razorpayOrderId,
        amount: c.amountPaise,
        method: 'upi',
        fee,
        status: 'captured',
        contact: '+919800000000',
      },
    },
  },
});

async function verify(c: Created, paymentId: string, signature?: string) {
  return call<Status>('POST', `/v1/bookings/${c.bookingId}/payment/verify`, ids.users.rahul, {
    body: {
      razorpayOrderId: c.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature:
        signature ??
        (await hmacSha256Hex(FAKE_KEYS.keySecret, `${c.razorpayOrderId}|${paymentId}`)),
    },
  });
}

const stateOf = async (id: string) =>
  (await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, id)).get())
    ?.state;
const ledgerSum = async (id: string) =>
  Number(
    (
      await db
        .select({ total: sum(ledgerEntries.amountPaise) })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.bookingId, id))
        .get()
    )?.total ?? 0,
  );
const ledgerRows = async (id: string) =>
  (await db.select().from(ledgerEntries).where(eq(ledgerEntries.bookingId, id))).length;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.parse('2026-11-22T06:00:00Z'));
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('POST /v1/bookings', () => {
  it('needs a signed-in guest and an Idempotency-Key', async () => {
    expect(
      (await call('POST', '/v1/bookings', undefined, { body: order(), key: newKey() })).status,
    ).toBe(401);
    expect((await call('POST', '/v1/bookings', ids.users.rahul, { body: order() })).status).toBe(
      400,
    );
  });

  it("prices on the server, ignores a client amount, and refuses another guest's address", async () => {
    const res = await checkout(order({ totalPaise: 100, date: '2026-12-31' }));
    expect(res.status).toBe(201);
    // 6 × ₹1,800 + ₹10 + ₹262 processing.
    expect(res.body.amountPaise).toBe(1_107_200);
    expect(res.body.code).toMatch(/^SZ-\d+$/);
    expect(await stateOf(res.body.bookingId)).toBe('payment_pending');
    expect(timers.create).toHaveBeenCalledWith({
      id: res.body.bookingId,
      params: expect.objectContaining({ date: '2026-12-31', slot: 'dinner' }),
    });

    const other = await checkout(order({ addressId: ids.addresses.krupaHome, date: '2027-01-01' }));
    expect(other.status).toBe(404);
  });

  it('replays the same response for the same key', async () => {
    const key = newKey();
    const first = await checkout(order({ date: '2027-01-02' }), key);
    const again = await checkout(order({ date: '2027-01-02' }), key);
    expect(again.headers.get('Idempotent-Replayed')).toBe('true');
    expect(again.body.bookingId).toBe(first.body.bookingId);
  });

  it('keeps a second guest off a slot that is being paid for', async () => {
    expect((await checkout(order({ date: '2027-01-03' }))).status).toBe(201);
    const krupa = await checkout(
      order({ date: '2027-01-03', addressId: ids.addresses.krupaHome }),
      newKey(),
      ids.users.krupa,
    );
    expect(krupa.status).toBe(409);
  });

  it('refuses a group below the chef minimum or out of range', async () => {
    expect((await checkout(order({ guests: 1, date: '2027-01-07' }))).status).toBe(422);
  });
});

describe('paid = signature + captured webhook', () => {
  it('rejects a bad SDK signature', async () => {
    const c = (await checkout(order({ date: '2027-01-08' }))).body;
    const res = await verify(c, 'pay_x', 'deadbeef');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'PAYMENT_SIGNATURE_INVALID' });
  });

  it('rejects a webhook with a bad signature', async () => {
    const c = (await checkout(order({ date: '2027-01-09' }))).body;
    expect(await webhook(captured(c, 'pay_bad'), 'evt_bad', 'nope')).toBe(401);
    expect(await stateOf(c.bookingId)).toBe('payment_pending');
  });

  it('verify then webhook: requested once, ledger balanced, replays ignored', async () => {
    const c = (await checkout(order({ date: '2026-12-26' }))).body;
    const v = await verify(c, 'pay_a');
    expect(v.body).toMatchObject({ state: 'payment_pending', paid: false });

    expect(await webhook(captured(c, 'pay_a'), 'evt_a')).toBe(200);
    expect(await stateOf(c.bookingId)).toBe('requested');
    expect(timers.get).toHaveBeenCalledWith(c.bookingId);
    expect(sendEvent).toHaveBeenCalledWith({ type: PAYMENT_CAPTURED, payload: {} });
    expect(await ledgerSum(c.bookingId)).toBe(0);
    const rows = await ledgerRows(c.bookingId);

    expect(await webhook(captured(c, 'pay_a'), 'evt_a')).toBe(200);
    expect(await ledgerRows(c.bookingId)).toBe(rows);

    const p = await db.select().from(payments).where(eq(payments.bookingId, c.bookingId)).get();
    expect(p).toMatchObject({
      status: 'captured',
      razorpayPaymentId: 'pay_a',
      gatewayFeePaise: 26_130,
    });
    const status = await call<Status>(
      'GET',
      `/v1/bookings/${c.bookingId}/payment`,
      ids.users.rahul,
    );
    expect(status.body).toMatchObject({ state: 'requested', paid: true });
  });

  it('webhook then verify ends the same way', async () => {
    const c = (await checkout(order({ date: '2026-12-27' }))).body;
    expect(await webhook(captured(c, 'pay_b'), 'evt_b')).toBe(200);
    expect(await stateOf(c.bookingId)).toBe('payment_pending');

    expect((await verify(c, 'pay_b')).body).toMatchObject({ state: 'requested', paid: true });
    expect((await verify(c, 'pay_b')).body).toMatchObject({ state: 'requested', paid: true });
    expect(await ledgerSum(c.bookingId)).toBe(0);
  });

  it('refunds a capture that lands after the checkout expired', async () => {
    const c = (await checkout(order({ date: '2027-01-10' }))).body;
    await transition(db, c.bookingId, { type: 'checkout_expired' }, { kind: 'system' });

    expect(await webhook(captured(c, 'pay_late'), 'evt_late')).toBe(200);
    expect(await stateOf(c.bookingId)).toBe('expired');
    const r = await db.select().from(refunds).where(eq(refunds.bookingId, c.bookingId)).get();
    expect(r).toMatchObject({ amountPaise: c.amountPaise, reason: 'checkout_expired' });
    expect(await ledgerSum(c.bookingId)).toBe(0);
  });
});

describe('POST /v1/dev/razorpay/orders/:orderId/pay', () => {
  it('pays like the SDK and webhook on the development API', async () => {
    const c = (await checkout(order({ date: '2027-01-14' }))).body;
    const paid = await call<{ razorpayPaymentId: string; razorpaySignature: string }>(
      'POST',
      `/v1/dev/razorpay/orders/${c.razorpayOrderId}/pay`,
      ids.users.rahul,
    );
    expect(paid.status).toBe(200);
    const v = await verify(c, paid.body.razorpayPaymentId, paid.body.razorpaySignature);
    expect(v.body).toMatchObject({ state: 'requested', paid: true });
  });
});
