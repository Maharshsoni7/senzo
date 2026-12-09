import { env } from 'cloudflare:workers';
import { eq, isNull } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { notifications, outboxEvents } from '../../db/schema';
import { transition } from '../bookings/transition';
import { messagesFor, type BookingContext } from './copy';
import { dispatchOutbox } from './service';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T>(method: 'GET' | 'POST', path: string, userId?: string, body?: unknown) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  const res = await app.request(
    path,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}

type Item = { id: string; event: string; title: string; deepLink: string | null; read: boolean };
type List = { items: Item[]; nextCursor: string | null; unread: number };

let ids: SeedIds;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.parse('2026-11-22T06:00:00Z'));
  ({ ids } = await seed(db));
  await db.delete(outboxEvents);
});
afterAll(() => vi.useRealTimers());

describe('dispatchOutbox (cron)', () => {
  it('turns booking events into notifications for the right side, once', async () => {
    await transition(
      db,
      ids.bookings.sz1052,
      { type: 'chef_accepted', allergiesAck: true },
      {
        kind: 'chef',
      },
    );
    await db.insert(outboxEvents).values([
      { type: 'booking.requested', payload: { bookingId: ids.bookings.sz1048 } },
      { type: 'booking.possible_no_show', payload: { bookingId: ids.bookings.sz1052 } },
    ]);

    expect(await dispatchOutbox(db)).toBe(2);
    expect(await dispatchOutbox(db)).toBe(0);
    expect(await db.select().from(outboxEvents).where(isNull(outboxEvents.publishedAt))).toEqual(
      [],
    );

    const krupa = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, ids.users.krupa));
    expect(krupa).toMatchObject([
      { event: 'booking.confirmed', title: 'Booking confirmed', channel: 'in_app' },
    ]);
    expect(krupa[0]!.deepLink).toBe(`/booking/${ids.bookings.sz1052}`);

    const ananya = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, ids.users.ananya));
    expect(ananya).toMatchObject([{ event: 'booking.requested', title: 'New booking request' }]);
  });
});

describe('GET /v1/me/notifications', () => {
  it('needs a signed-in user', async () => {
    expect((await call('GET', '/v1/me/notifications')).status).toBe(401);
  });

  it("lists only the caller's notifications, newest first, with a cursor", async () => {
    vi.setSystemTime(Date.parse('2026-11-22T07:00:00Z'));
    await db.insert(outboxEvents).values({
      type: 'booking.reminder',
      payload: { bookingId: ids.bookings.sz1052, reminder: '24h' },
    });
    await dispatchOutbox(db);

    const first = await call<List>('GET', '/v1/me/notifications?limit=1', ids.users.krupa);
    expect(first.body.items.map((n) => n.title)).toEqual(['Ananya is cooking for you tomorrow']);
    expect(first.body.unread).toBe(2);
    const second = await call<List>(
      'GET',
      `/v1/me/notifications?limit=1&cursor=${first.body.nextCursor}`,
      ids.users.krupa,
    );
    expect(second.body.items.map((n) => n.event)).toEqual(['booking.confirmed']);
    expect(second.body.nextCursor).toBeNull();

    const rahul = await call<List>('GET', '/v1/me/notifications', ids.users.rahul);
    expect(rahul.body).toEqual({ items: [], nextCursor: null, unread: 0 });
  });

  it('marks one read, then all', async () => {
    const { body } = await call<List>('GET', '/v1/me/notifications', ids.users.krupa);
    const one = await call<{ unread: number }>(
      'POST',
      '/v1/me/notifications/read',
      ids.users.krupa,
      {
        ids: [body.items[0]!.id],
      },
    );
    expect(one.body.unread).toBe(1);

    // Someone else's id is ignored.
    await call('POST', '/v1/me/notifications/read', ids.users.rahul, { ids: [body.items[1]!.id] });
    const all = await call<{ unread: number }>(
      'POST',
      '/v1/me/notifications/read',
      ids.users.krupa,
      {},
    );
    expect(all.body.unread).toBe(0);
    const after = await call<List>('GET', '/v1/me/notifications', ids.users.krupa);
    expect(after.body.items.every((n) => n.read)).toBe(true);
  });
});

describe('copy', () => {
  const b: BookingContext = {
    id: 'bk',
    code: 'SZ-1',
    date: '2026-12-19',
    slot: 'dinner',
    chefName: 'Ananya Mehta',
    guestName: 'Rahul D.',
    etaMinutes: 30,
    cancelledBy: null,
  };

  it('tells the other side about a cancellation', () => {
    expect(messagesFor('booking.cancelled', { ...b, cancelledBy: 'guest' })[0]!.to).toBe('chef');
    expect(messagesFor('booking.cancelled', { ...b, cancelledBy: 'chef' })[0]!.to).toBe('guest');
  });

  it('says the time in IST and never includes a code', () => {
    const [guest, chef] = messagesFor('booking.reminder', b, { reminder: '2h' });
    expect(guest!.title).toBe('Ananya is cooking for you in 2 hours');
    expect(chef!.body).toBe('Sat, 19 Dec, 7:30 pm');
    const all = ['booking.on_the_way', 'booking.done', 'booking.confirmed'].flatMap((e) =>
      messagesFor(e, b),
    );
    expect(all.every((m) => !/\d{4}/.test(m.title + m.body.replace('2026', '')))).toBe(true);
  });

  it('ignores events with nothing to say', () => {
    expect(messagesFor('booking.possible_no_show', b)).toEqual([]);
  });
});

describe('a busy minute', () => {
  it('writes many notifications in one run within D1 parameter limits', async () => {
    const reminder = {
      type: 'booking.reminder',
      payload: { bookingId: ids.bookings.sz1051, reminder: '2h' },
    };
    for (let i = 0; i < 3; i++) {
      await db.insert(outboxEvents).values(Array.from({ length: 10 }, () => reminder));
    }
    expect(await dispatchOutbox(db)).toBe(60);
  });
});
