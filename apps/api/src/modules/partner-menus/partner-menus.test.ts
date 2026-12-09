import { env } from 'cloudflare:workers';
import type { MenuBodyInput, PartnerMenu } from '@senzo/schemas';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { earnPerGuest } from './service';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = PartnerMenu & { detail?: string }>(
  method: 'GET' | 'POST' | 'PUT',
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

let ids: SeedIds;
const mine = async () =>
  (await call<{ items: PartnerMenu[] }>('GET', '/v1/partner/menus', ids.users.ananya)).body.items;
const classic = async () => (await mine()).find((m) => m.id === ids.menus.gujaratiClassic)!;

/** The saved menu as a request body, ids included. */
const asBody = (m: PartnerMenu): MenuBodyInput => ({
  name: m.name,
  summary: m.summary,
  isLive: m.isLive,
  minBookingPaise: m.minBookingPaise,
  grocerySavingPaise: m.grocerySavingPaise,
  offersJain: m.offersJain,
  offersNog: m.offersNog,
  bands: m.bands.map(({ earnPerGuestPaise: _, ...b }) => b),
  courses: m.courses.map((c) => ({
    id: c.id,
    name: c.name,
    options: c.options.map(({ dishName: _, ...o }) => o),
  })),
  addons: m.addons,
});
const put = (menuId: string, body: unknown, userId = ids.users.ananya) =>
  call('PUT', `/v1/partner/menus/${menuId}`, userId, body);

beforeAll(async () => {
  ({ ids } = await seed(db));
});

describe('GET /v1/partner/menus (C20)', () => {
  it('is for chefs only', async () => {
    expect((await call('GET', '/v1/partner/menus')).status).toBe(401);
    expect((await call('GET', '/v1/partner/menus', ids.users.rahul)).status).toBe(403);
  });

  it("lists the chef's menus with courses, dish names and earnings per band", async () => {
    const menus = await mine();
    expect(menus.map((m) => m.name)).toEqual(
      expect.arrayContaining(['Gujarati Classic', 'Festive Thali']),
    );
    const m = await classic();
    expect(m.courses.length).toBeGreaterThan(0);
    expect(m.courses[0]!.options[0]!.dishName).toEqual(expect.any(String));
    const band = m.bands[0]!;
    expect(band.earnPerGuestPaise).toBe(earnPerGuest(band.pricePerGuestPaise));
    // ₹2,200: 15% fee ₹330, 18% GST on it ₹59.40.
    expect(earnPerGuest(220_000)).toBe(220_000 - 33_000 - 5_940);
  });
});

describe('PUT /v1/partner/menus/:id', () => {
  it('saves changes and keeps ids, so a guest quote with old picks still works', async () => {
    const before = await classic();
    const body = asBody(before);
    body.bands[0]!.pricePerGuestPaise -= 10_000;
    body.addons = [...body.addons, { name: 'Masala chaas', pricePerGuestPaise: 4_000 }];

    const res = await put(before.id, body);
    expect(res.status).toBe(200);
    expect(res.body.bands[0]!.pricePerGuestPaise).toBe(
      before.bands[0]!.pricePerGuestPaise - 10_000,
    );
    expect(res.body.courses.map((c) => c.id)).toEqual(before.courses.map((c) => c.id));
    const optionIds = (m: PartnerMenu) => m.courses.flatMap((c) => c.options.map((o) => o.id));
    expect(optionIds(res.body)).toEqual(optionIds(before));
    expect(res.body.addons).toHaveLength(before.addons.length + 1);

    const quote = await call<{ addons: { id: string }[] }>('POST', '/v1/quotes', ids.users.rahul, {
      menuId: before.id,
      guests: 4,
      options: [before.courses[0]!.options.at(-1)!.id],
      addons: [before.addons[0]!.id],
    });
    expect(quote.status).toBe(200);
    expect(quote.body.addons.map((a) => a.id)).toEqual([before.addons[0]!.id]);
  });

  it('enforces the pricing rules', async () => {
    const base = asBody(await classic());
    const withBands = (bands: MenuBodyInput['bands']) =>
      put(ids.menus.gujaratiClassic, { ...base, bands });

    const rising = await withBands([
      { minGuests: 2, maxGuests: 4, pricePerGuestPaise: 200_000 },
      { minGuests: 5, maxGuests: 10, pricePerGuestPaise: 210_000 },
    ]);
    expect(rising.status).toBe(400);
    const gap = await withBands([
      { minGuests: 2, maxGuests: 4, pricePerGuestPaise: 200_000 },
      { minGuests: 6, maxGuests: 10, pricePerGuestPaise: 180_000 },
    ]);
    expect(gap.status).toBe(400);
    expect(
      (await put(ids.menus.gujaratiClassic, { ...base, minBookingPaise: 420_000 })).status,
    ).toBe(400);
    expect((await put(ids.menus.gujaratiClassic, { ...base, courses: [] })).status).toBe(400);
  });

  it('needs a Jain dish in every course when Jain is offered', async () => {
    const base = asBody(await classic());
    const noJain = {
      ...base,
      offersJain: true,
      courses: base.courses.map((c) => ({
        ...c,
        options: c.options.map((o) => ({ ...o, jainFlag: 'not_jain' as const })),
      })),
    };
    expect((await put(ids.menus.gujaratiClassic, noJain)).status).toBe(400);
    expect((await put(ids.menus.gujaratiClassic, { ...noJain, offersJain: false })).status).toBe(
      200,
    );
  });

  it("refuses another chef's menu or dishes", async () => {
    const base = asBody(await classic());
    expect((await put(ids.menus.gujaratiClassic, base, ids.users.rohan)).status).toBe(404);
    const foreign = {
      ...base,
      courses: [{ name: 'Main', options: [{ dishId: 'dish_not_mine' }] }],
    };
    expect((await put(ids.menus.gujaratiClassic, foreign)).status).toBe(400);
  });
});

describe('POST /v1/partner/menus', () => {
  it('creates a hidden menu that guests don’t see until it goes live', async () => {
    const dishId = (await classic()).courses[0]!.options[0]!.dishId;
    const created = await call('POST', '/v1/partner/menus', ids.users.ananya, {
      name: 'Monsoon Special',
      isLive: false,
      minBookingPaise: 300_000,
      offersJain: false,
      offersNog: false,
      bands: [{ minGuests: 2, maxGuests: 6, pricePerGuestPaise: 150_000 }],
      courses: [{ name: 'Starter', options: [{ dishId }] }],
      addons: [],
    });
    expect(created.status).toBe(201);
    expect((await mine()).at(-1)!.name).toBe('Monsoon Special');

    const publicMenus = async () =>
      (await call<{ items: { id: string }[] }>('GET', `/v1/chefs/${ids.chefs.ananya}/menus`)).body
        .items;
    expect((await publicMenus()).map((m) => m.id)).not.toContain(created.body.id);

    await put(created.body.id, { ...asBody(created.body), isLive: true });
    expect((await publicMenus()).map((m) => m.id)).toContain(created.body.id);
  });
});
