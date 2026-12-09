import { env } from 'cloudflare:workers';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { dishes } from '../../db/schema';
import { createMenuRequest, sendProposal } from '../menu-requests/service';
import { scan } from './service';

const db = createDb(env.DB);
const app = createApp();
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T>(method: 'GET' | 'POST', path: string, userId: string, body?: unknown) {
  const res = await app.request(
    path,
    {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await tokenFor(userId)}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}

type Msg = { id: string; mine: boolean; body: string; read: boolean };
type List = { thread: { otherName: string; canSend: boolean; title: string }; items: Msg[] };
type Sent = { message: Msg; warnings: string[] };

let ids: SeedIds;
let threadId: string;
const open = (userId: string, body: object) =>
  call<{ id: string }>('POST', '/v1/threads', userId, body);
const send = (userId: string, text: string) =>
  call<Sent>('POST', `/v1/threads/${threadId}/messages`, userId, { body: text });
const read = (userId: string, after?: string) =>
  call<List>('GET', `/v1/threads/${threadId}/messages${after ? `?after=${after}` : ''}`, userId);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-11-22T06:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('booking chat (G15)', () => {
  it('opens once the chef has accepted, for the two people on the booking', async () => {
    expect((await open(ids.users.krupa, { bookingId: ids.bookings.sz1048 })).status).toBe(409);
    expect((await open(ids.users.krupa, { bookingId: ids.bookings.sz1051 })).status).toBe(404);
    expect((await open(ids.users.rahul, {})).status).toBe(400);

    const guest = await open(ids.users.rahul, { bookingId: ids.bookings.sz1051 });
    const chef = await open(ids.users.ananya, { bookingId: ids.bookings.sz1051 });
    expect(guest.status).toBe(200);
    expect(chef.body.id).toBe(guest.body.id);
    threadId = guest.body.id;
  });

  it('masks phone numbers and warns about UPI and cash', async () => {
    const res = await send(ids.users.rahul, 'Call me on +91 98765 43210, can I pay cash?');
    expect(res.status).toBe(201);
    expect(res.body.message.body).toBe('Call me on ••••••••••, can I pay cash?');
    expect(res.body.warnings).toEqual(['phone', 'cash']);
    expect((await send(ids.users.ananya, 'Send to ananya@okhdfc')).body.warnings).toEqual(['upi']);
  });

  it('shows each side its own messages and marks the other side’s read', async () => {
    const chef = await read(ids.users.ananya);
    expect(chef.body.thread).toMatchObject({
      otherName: 'Rahul D.',
      title: 'SZ-1051',
      canSend: true,
    });
    expect(chef.body.items.map((m) => m.mine)).toEqual([false, true]);

    const guest = await read(ids.users.rahul);
    expect(guest.body.thread.otherName).toBe('Ananya Mehta');
    expect(guest.body.items[0]).toMatchObject({ mine: true, read: true });
    expect((await read(ids.users.krupa)).status).toBe(404);
  });

  it('returns only newer messages when polling', async () => {
    const last = (await read(ids.users.rahul)).body.items.at(-1)!.id;
    expect((await read(ids.users.rahul, last)).body.items).toEqual([]);
    at('2026-11-22T06:01:00Z');
    await send(ids.users.ananya, 'See you on the 19th');
    expect((await read(ids.users.rahul, last)).body.items.map((m) => m.body)).toEqual([
      'See you on the 19th',
    ]);
  });

  it('closes 24 hours after the job', async () => {
    at('2026-12-20T14:00:00Z');
    expect((await read(ids.users.rahul)).body.thread.canSend).toBe(false);
    expect((await send(ids.users.rahul, 'Thanks!')).status).toBe(409);
    at('2026-11-22T06:05:00Z');
  });
});

describe('proposal chat', () => {
  it('lets the guest talk to a chef about their menu before booking', async () => {
    const created = await createMenuRequest(db, ids.users.rahul, {
      occasion: 'Family dinner',
      guests: 6,
      date: '2026-12-26',
      slot: 'dinner',
      cuisines: [],
      foodRule: 'regular',
      budgetTier: 'special',
      mustHaves: null,
      groceries: 'chef',
      addressId: ids.addresses.rahulHome,
    });
    const [dish] = await db
      .insert(dishes)
      .values({ chefId: ids.chefs.ananya, name: 'Undhiyu', course: 'Main', foodType: 'veg' })
      .returning({ id: dishes.id });
    const sent = await sendProposal(db, ids.chefs.ananya, created.id, {
      name: 'Family Dinner',
      dishIds: [dish!.id],
      pricePerGuestPaise: 120_000,
      bringsHelper: false,
      note: null,
    });

    const res = await open(ids.users.rahul, { proposalId: sent.myProposal!.id });
    expect(res.status).toBe(200);
    expect(res.body.id).not.toBe(threadId);
    expect((await open(ids.users.krupa, { proposalId: sent.myProposal!.id })).status).toBe(404);
    threadId = res.body.id;
    expect((await read(ids.users.ananya)).body.thread).toMatchObject({
      title: created.code,
      canSend: true,
    });
  });
});

describe('scan', () => {
  it('finds Indian mobile numbers written with spaces or dashes', () => {
    expect(scan('9876543210').warnings).toEqual(['phone']);
    expect(scan('98765-43210').masked).toBe('••••••••••');
    expect(scan('Table for 12 at 7:30').warnings).toEqual([]);
    expect(scan('Pay by UPI to raj.k@ybl').warnings).toEqual(['upi']);
    expect(scan('Nakad dena hoga').warnings).toEqual(['cash']);
  });
});
