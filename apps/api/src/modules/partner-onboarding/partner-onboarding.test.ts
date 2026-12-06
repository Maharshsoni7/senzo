import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { chefs, menuBands, setMenus } from '../../db/schema';
import { earnPerGuest, goLive } from './service';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  userId?: string,
  body?: unknown,
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  const res = await app.request(
    `/v1/partner${path}`,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
  );
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

type State = {
  chef: { id: string; displayName: string; status: string } | null;
  dishes: { id: string; name: string }[];
  pricePerGuestPaise: number | null;
  earnPerGuestPaise: number | null;
  cookingDays: number[];
  missing: string[];
  fields?: { missing: string[] };
};

const figure = { skin: '#D9A273', hair: '#1E1612', apron: '#2F6B4F', longHair: true, beard: false };
const dish = (name: string) => ({ name, course: 'Main', foodType: 'veg' });

let ids: SeedIds;
let krupa: string;

beforeAll(async () => {
  ({ ids } = await seed(db));
  krupa = ids.users.krupa;
});

describe('chef onboarding (C01, C03)', () => {
  it('starts with no chef and every step missing', async () => {
    expect((await call('GET', '/onboarding')).status).toBe(401);
    const { status, body } = await call<State>('GET', '/onboarding', krupa);
    expect(status).toBe(200);
    expect(body).toMatchObject({ chef: null, missing: ['profile', 'dishes', 'price', 'days'] });
  });

  it('needs a profile before anything else', async () => {
    expect((await call('POST', '/dishes', krupa, dish('Dal'))).status).toBe(403);
    expect((await call('POST', '/go-live', krupa)).status).toBe(403);
  });

  it('creates a draft chef with a unique slug on the first profile save', async () => {
    const { body } = await call<State>('PUT', '/profile', krupa, {
      displayName: 'Krupa Shah',
      figure,
    });
    expect(body.chef).toMatchObject({ displayName: 'Krupa Shah', status: 'draft' });
    const row = await db.select().from(chefs).where(eq(chefs.userId, krupa)).get();
    expect(row?.slug).toBe('krupa-shah');

    await call('PUT', '/profile', krupa, { displayName: 'Krupa S. Shah', figure });
    const again = await db.select().from(chefs).where(eq(chefs.userId, krupa)).all();
    expect(again).toHaveLength(1);
    expect(again[0]!.displayName).toBe('Krupa S. Shah');
  });

  it('adds up to 6 signature dishes, validates them and keeps them private to the chef', async () => {
    expect(
      (await call('POST', '/dishes', krupa, { ...dish('Dal'), description: 'x'.repeat(91) }))
        .status,
    ).toBe(400);
    expect((await call('POST', '/dishes', krupa, { ...dish('Dal'), course: 'Soup' })).status).toBe(
      400,
    );

    const added = [];
    for (const name of ['Dal Dhokli', 'Handvo', 'Khichu', 'Muthia', 'Thepla', 'Basundi']) {
      const res = await call<{ id: string; reviewStatus: string }>(
        'POST',
        '/dishes',
        krupa,
        dish(name),
      );
      expect(res.status).toBe(201);
      expect(res.body.reviewStatus).toBe('approved');
      added.push(res.body.id);
    }
    expect((await call('POST', '/dishes', krupa, dish('One more'))).status).toBe(409);

    const edited = await call<{ name: string }>('PATCH', `/dishes/${added[0]}`, krupa, {
      ...dish('Dal Dhokli'),
      course: 'Thali',
    });
    expect(edited.status).toBe(200);
    expect((await call('DELETE', `/dishes/${added[5]}`, krupa)).status).toBe(204);
    expect((await call('DELETE', `/dishes/${added[4]}`, ids.users.ananya)).status).toBe(404);
  });

  it("won't remove a dish a set menu uses", async () => {
    const { body } = await call<State>('GET', '/onboarding', ids.users.ananya);
    const onMenu = body.dishes.find((d) => d.name === 'Khandvi Tacos')!;
    expect((await call('DELETE', `/dishes/${onMenu.id}`, ids.users.ananya)).status).toBe(409);
  });

  it('keeps the price as one Signature menu with one band and says what the chef earns', async () => {
    expect((await call('PUT', '/price', krupa, { pricePerGuestPaise: 180_050 })).status).toBe(400);
    expect((await call('PUT', '/price', krupa, { pricePerGuestPaise: 40_000 })).status).toBe(400);

    await call('PUT', '/price', krupa, { pricePerGuestPaise: 150_000 });
    const { body } = await call('PUT', '/price', krupa, { pricePerGuestPaise: 180_000 });
    expect(body).toEqual({ pricePerGuestPaise: 180_000, earnPerGuestPaise: 148_140 });

    const chef = (await db.select().from(chefs).where(eq(chefs.userId, krupa)).get())!;
    const menus = await db.select().from(setMenus).where(eq(setMenus.chefId, chef.id));
    expect(menus).toHaveLength(1);
    const bands = await db.select().from(menuBands).where(eq(menuBands.menuId, menus[0]!.id));
    expect(bands).toMatchObject([
      { menuId: menus[0]!.id, minGuests: 2, maxGuests: 12, pricePerGuestPaise: 180_000 },
    ]);
  });

  it('replaces cooking days', async () => {
    await call('PUT', '/cooking-days', krupa, { weekdays: [1, 2] });
    const { body } = await call('PUT', '/cooking-days', krupa, { weekdays: [6, 0, 6] });
    expect(body).toEqual({ weekdays: [0, 6] });
    expect((await call<State>('GET', '/onboarding', krupa)).body.cookingDays).toEqual([0, 6]);
  });

  it('lists what is missing, then goes live once everything is done', async () => {
    await call('PUT', '/cooking-days', krupa, { weekdays: [] });
    const blocked = await call<State>('POST', '/go-live', krupa);
    expect(blocked.status).toBe(422);
    expect(blocked.body.fields?.missing).toEqual(['days']);

    await call('PUT', '/cooking-days', krupa, { weekdays: [0, 6] });
    const { status, body } = await call<State>('POST', '/go-live', krupa);
    expect(status).toBe(200);
    expect(body.chef?.status).toBe('live');
    expect(body.missing).toEqual([]);
    expect((await call('POST', '/go-live', krupa)).status).toBe(409);
  });

  it('sends the chef for review outside development', async () => {
    const chef = (await db.select().from(chefs).where(eq(chefs.userId, krupa)).get())!;
    await db.update(chefs).set({ status: 'draft' }).where(eq(chefs.id, chef.id));
    const out = await goLive(db, { ENVIRONMENT: 'production' }, krupa);
    expect(out.chef?.status).toBe('in_review');
  });

  it('hides chefs that are not live from guests', async () => {
    const res = await app.request('/v1/chefs?limit=50', {}, env);
    const list = (await res.json()) as { items: { slug: string }[] };
    expect(list.items.map((c) => c.slug)).not.toContain('krupa-shah');
  });
});

describe('earnPerGuest', () => {
  it('takes the 15% fee and 18% GST on it', () => {
    expect(earnPerGuest(180_000)).toBe(148_140);
    expect(earnPerGuest(50_000)).toBe(41_150);
  });
});
