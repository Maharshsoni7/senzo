import { env } from 'cloudflare:workers';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';

const db = createDb(env.DB);
const app = createApp();
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = { detail?: string }>(
  method: 'GET' | 'POST',
  path: string,
  userId?: string,
  opts: { body?: unknown; key?: string } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  if (opts.key) headers['Idempotency-Key'] = opts.key;
  const body = method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined;
  const res = await app.request(path, { method, headers, body }, env);
  return { status: res.status, body: (await res.json()) as T };
}

type Quote = {
  window: string;
  paidPaise: number;
  refund: { totalPaise: number; toCardPaise: number; toWalletPaise: number };
  fullRefundUntil: string;
  halfRefundUntil: string;
};
type Cancelled = { booking: { state: string; cancelledBy: string }; refund: Quote['refund'] };

let ids: SeedIds;
const quote = () =>
  call<Quote>('GET', `/v1/bookings/${ids.bookings.sz1051}/cancellation-quote`, ids.users.rahul);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-11-22T06:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('GET /v1/bookings/:id/cancellation-quote (SZ-1051, dinner 19 Dec 7:30 PM IST)', () => {
  it("is only for the guest's own, still cancellable booking", async () => {
    const path = `/v1/bookings/${ids.bookings.sz1051}/cancellation-quote`;
    expect((await call('GET', path)).status).toBe(401);
    expect((await call('GET', path, ids.users.krupa)).status).toBe(404);
    expect(
      (await call('GET', `/v1/bookings/${ids.bookings.sz1042}/cancellation-quote`, ids.users.rahul))
        .status,
    ).toBe(409);
  });

  it('follows the 48 h / 24 h windows', async () => {
    const full = await quote();
    expect(full.body).toMatchObject({
      window: 'full',
      paidPaise: 1_097_600,
      refund: { totalPaise: 1_097_600, toCardPaise: 1_097_600, toWalletPaise: 0 },
      fullRefundUntil: '2026-12-17T14:00:00.000Z',
      halfRefundUntil: '2026-12-18T14:00:00.000Z',
    });

    at('2026-12-18T08:00:00Z');
    // Half the menu; the convenience fee comes back only with a full refund (Q3).
    expect((await quote()).body).toMatchObject({ window: 'half', refund: { totalPaise: 540_000 } });

    at('2026-12-19T04:00:00Z');
    expect((await quote()).body).toMatchObject({ window: 'none', refund: { totalPaise: 0 } });

    at('2026-12-19T14:00:00Z');
    expect((await quote()).status).toBe(409);
  });
});

describe('POST /v1/bookings/:id/cancel', () => {
  const cancel = (key?: string, body: unknown = { reason: 'Plans changed' }) =>
    call<Cancelled>('POST', `/v1/bookings/${ids.bookings.sz1051}/cancel`, ids.users.rahul, {
      key,
      body,
    });

  it('needs an Idempotency-Key', async () => {
    at('2026-12-18T08:00:00Z');
    expect((await cancel()).status).toBe(400);
  });

  it('cancels with the quoted refund, and replays the same key', async () => {
    const quoted = (await quote()).body.refund;
    const first = await cancel('cancel-sz1051-a');
    expect(first.status).toBe(200);
    expect(first.body.booking).toMatchObject({ state: 'cancelled', cancelledBy: 'guest' });
    expect(first.body.refund).toEqual(quoted);

    const again = await cancel('cancel-sz1051-a');
    expect(again).toEqual(first);
    expect((await cancel('cancel-sz1051-a', { reason: 'Other' })).status).toBe(422);
  });

  it('refuses a second cancellation', async () => {
    expect((await cancel('cancel-sz1051-b')).status).toBe(409);
  });
});
