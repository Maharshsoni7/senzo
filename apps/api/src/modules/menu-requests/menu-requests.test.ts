import { env } from 'cloudflare:workers';
import type { MenuRequest, PartnerMenuRequest } from '@senzo/schemas';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { chefs, dishes, notifications, requestInvites } from '../../db/schema';
import { dispatchOutbox } from '../notifications/service';
import { earnPerGuest } from '../partner-menus/service';

const db = createDb(env.DB);
const app = createApp();
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));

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
  return { status: res.status, body: (await res.json()) as T & { code?: string } };
}

let ids: SeedIds;
let requestId: string;
let invited: { chefId: string; userId: string }[];

const ask = (over: object = {}) =>
  call<{ id: string; code: string; matchedChefs: number }>(
    'POST',
    '/v1/menu-requests',
    ids.users.rahul,
    {
      occasion: 'Family dinner',
      guests: 6,
      date: '2026-12-26',
      slot: 'dinner',
      budgetTier: 'special',
      mustHaves: 'Undhiyu',
      addressId: ids.addresses.rahulHome,
      ...over,
    },
  );
const propose = (userId: string, dishIds: string[], over: object = {}) =>
  call<PartnerMenuRequest>('POST', `/v1/partner/menu-requests/${requestId}/proposals`, userId, {
    name: 'Family Gujarati Dinner',
    dishIds,
    pricePerGuestPaise: 120_000,
    bringsHelper: false,
    note: 'Everything fresh',
    ...over,
  });
const guestView = () => call<MenuRequest>('GET', `/v1/menu-requests/${requestId}`, ids.users.rahul);

/** A dish owned by the chef, so it can go on a proposal. */
async function dishOf(chefId: string) {
  const [d] = await db
    .insert(dishes)
    .values({
      chefId,
      name: 'Dal Dhokli',
      course: 'Main',
      foodType: 'veg',
      reviewStatus: 'approved',
    })
    .returning({ id: dishes.id });
  return d!.id;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-11-22T06:00:00Z');
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('POST /v1/menu-requests (G23)', () => {
  it('needs a signed-in guest, their own address and a date from tomorrow', async () => {
    expect((await call('POST', '/v1/menu-requests', undefined, {})).status).toBe(401);
    expect((await ask({ addressId: ids.addresses.krupaHome })).status).toBe(400);
    expect((await ask({ date: '2026-11-22' })).status).toBe(400);
    expect((await ask({ occasion: '' })).status).toBe(400);
  });

  it('invites matching live chefs and gives a REQ- code', async () => {
    const res = await ask();
    expect(res.status).toBe(201);
    expect(res.body.code).toBe('REQ-201');
    expect(res.body.matchedChefs).toBeGreaterThanOrEqual(3);
    requestId = res.body.id;

    invited = await db
      .select({ chefId: requestInvites.chefId, userId: chefs.userId })
      .from(requestInvites)
      .innerJoin(chefs, eq(chefs.id, requestInvites.chefId))
      .where(eq(requestInvites.requestId, requestId));
    expect(invited.map((i) => i.chefId)).toContain(ids.chefs.ananya);

    const view = await guestView();
    expect(view.body).toMatchObject({
      code: 'REQ-201',
      occasion: 'Family dinner',
      status: 'open',
      invitedChefs: invited.length,
      proposals: [],
    });
    expect((await call('GET', `/v1/menu-requests/${requestId}`, ids.users.krupa)).status).toBe(404);
  });
});

describe('chef side (C21)', () => {
  it("shows the request without the guest's address or number", async () => {
    const list = await call<{ items: PartnerMenuRequest[] }>(
      'GET',
      '/v1/partner/menu-requests',
      ids.users.ananya,
    );
    const r = list.body.items.find((x) => x.id === requestId)!;
    expect(r).toMatchObject({
      guestName: 'Rahul D.',
      budget: { minPaise: 80_000, maxPaise: 150_000 },
      replies: 0,
      myProposal: null,
    });
    expect(JSON.stringify(r)).not.toMatch(/line1|phone|lat/);
    expect((await call('GET', '/v1/partner/menu-requests', ids.users.rahul)).status).toBe(403);
  });

  it('works out earnings on the server', async () => {
    const res = await call<{ grossPaise: number; earnPaise: number }>(
      'GET',
      `/v1/partner/menu-requests/${requestId}/earnings?pricePerGuestPaise=120000`,
      ids.users.ananya,
    );
    expect(res.body).toMatchObject({ grossPaise: 720_000, earnPaise: earnPerGuest(120_000) * 6 });
  });

  it('sends one menu per chef, from their own dishes', async () => {
    const own = await dishOf(ids.chefs.ananya);
    const foreign = await dishOf(invited.find((i) => i.chefId !== ids.chefs.ananya)!.chefId);
    expect((await propose(ids.users.ananya, [foreign])).status).toBe(400);

    const sent = await propose(ids.users.ananya, [own]);
    expect(sent.status).toBe(201);
    expect(sent.body.myProposal).toMatchObject({
      menu: { name: 'Family Gujarati Dinner', dishes: [{ course: 'Main', name: 'Dal Dhokli' }] },
      menuTotalPaise: 720_000,
      heldUntil: '2026-11-23T06:00:00.000Z',
      status: 'sent',
    });
    expect((await propose(ids.users.ananya, [own])).status).toBe(409);
  });

  it('shows the guest the menu, and the hold expires after 24 h', async () => {
    const view = await guestView();
    expect(view.body.proposals).toMatchObject([
      { chef: { id: ids.chefs.ananya, displayName: 'Ananya Mehta' }, pricePerGuestPaise: 120_000 },
    ]);
    at('2026-11-23T06:00:00Z');
    expect((await guestView()).body.proposals[0]!.status).toBe('expired');
    at('2026-11-22T07:00:00Z');
  });

  it('closes after 3 menus', async () => {
    const others = invited.filter((i) => i.chefId !== ids.chefs.ananya).slice(0, 3);
    for (const o of others.slice(0, 2)) {
      expect((await propose(o.userId, [await dishOf(o.chefId)])).status).toBe(201);
    }
    expect((await guestView()).body.status).toBe('closed');
    if (others[2]) {
      expect((await propose(others[2].userId, [await dishOf(others[2].chefId)])).status).toBe(409);
    }
  });

  it('tells invited chefs and the guest', async () => {
    await dispatchOutbox(db);
    const forAnanya = await db
      .select({ title: notifications.title })
      .from(notifications)
      .where(eq(notifications.userId, ids.users.ananya));
    expect(forAnanya.map((n) => n.title)).toContain('New menu request: Family dinner · 6 guests');
    const forRahul = await db
      .select({ title: notifications.title, deepLink: notifications.deepLink })
      .from(notifications)
      .where(eq(notifications.userId, ids.users.rahul));
    expect(forRahul).toContainEqual({
      title: 'Ananya sent you a menu',
      deepLink: `/plan/${requestId}`,
    });
  });
});

describe('reply window', () => {
  it('stops taking menus after 6 hours', async () => {
    at('2026-11-22T07:00:00Z');
    requestId = (await ask({ date: '2026-12-27' })).body.id;
    at('2026-11-22T13:00:00Z');
    expect((await guestView()).body.status).toBe('expired');
    expect((await propose(ids.users.ananya, [await dishOf(ids.chefs.ananya)])).status).toBe(409);
  });
});
