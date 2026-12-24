import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { addresses } from '../../db/schema';
import { decryptField, encryptField } from '../../lib/crypto';
import { inPolygon } from '../../lib/geo';

const db = createDb(env.DB);
const app = createApp();
const KEY = env.FIELD_ENC_KEY;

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
    `/v1${path}`,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
  );
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

type Addr = {
  id: string;
  line1: string;
  area: string;
  flat: string | null;
  gateNotes: string | null;
  isDefault: boolean;
  serviceArea: string | null;
};
type List = { items: Addr[] };
const SESSION = 'session-token-1';
const home = {
  placeId: 'dev_bodakdev',
  session: SESSION,
  flat: 'B-402',
  floor: '4th, lift available',
  building: 'Shaligram Heights',
  gate: "Gate 2 · tell guard 'Senzo for B-402'",
  landmark: 'Opp. Bodakdev garden',
  label: 'home',
};

let ids: SeedIds;

beforeAll(async () => {
  ({ ids } = await seed(db));
});

describe('field encryption', () => {
  it('round-trips and uses a fresh IV each time', async () => {
    const a = await encryptField(KEY, 'B-402');
    const b = await encryptField(KEY, 'B-402');
    expect(a).not.toBe(b);
    expect(a).not.toContain('B-402');
    expect(await decryptField(KEY, a)).toBe('B-402');
  });

  it('refuses a changed value', async () => {
    const [iv, body] = (await encryptField(KEY, 'B-402')).split('.');
    const flipped = body!.slice(0, -2) + (body!.endsWith('A=') ? 'B=' : 'A=');
    await expect(decryptField(KEY, `${iv}.${flipped}`)).rejects.toThrow();
  });
});

describe('inPolygon', () => {
  const ring: [number, number][] = [
    [72.45, 22.97],
    [72.61, 22.97],
    [72.61, 23.11],
    [72.45, 23.11],
    [72.45, 22.97],
  ];
  it('knows Bodakdev is in Ahmedabad West and Sanand is not', () => {
    expect(inPolygon(23.039, 72.507, ring)).toBe(true);
    expect(inPolygon(22.992, 72.381, ring)).toBe(false);
  });
});

describe('GET /v1/me (G14)', () => {
  it('needs a login', async () => {
    expect((await call('GET', '/me')).status).toBe(401);
  });

  it('returns name, phone, wallet, addresses and food profile', async () => {
    const { status, body } = await call('GET', '/me', ids.users.krupa);
    expect(status).toBe(200);
    expect(body).toEqual({
      id: ids.users.krupa,
      name: 'Krupa Shah',
      phone: '+919800000102',
      walletPaise: 0,
      addressCount: 1,
      foodProfile: { allergies: ['peanut'], jainCount: 4, noOnionGarlic: false, notes: null },
    });
  });

  it('changes the name', async () => {
    const { body } = await call('PATCH', '/me', ids.users.rahul, { name: 'Rahul D. Desai' });
    expect(body).toMatchObject({ name: 'Rahul D. Desai' });
  });
});

describe('PUT /v1/me/food-profile', () => {
  it('validates and saves, lower-casing and de-duplicating allergies', async () => {
    const bad = await call('PUT', '/me/food-profile', ids.users.rahul, {
      allergies: [],
      jainCount: 99,
      noOnionGarlic: false,
      notes: null,
    });
    expect(bad.status).toBe(400);

    const { status, body } = await call('PUT', '/me/food-profile', ids.users.rahul, {
      allergies: ['Peanut', 'peanut', 'Sesame'],
      jainCount: 2,
      noOnionGarlic: true,
      notes: 'No mushrooms',
    });
    expect(status).toBe(200);
    expect(body).toEqual({
      allergies: ['peanut', 'sesame'],
      jainCount: 2,
      noOnionGarlic: true,
      notes: 'No mushrooms',
    });
    expect(
      ((await call('GET', '/me', ids.users.rahul)).body as { foodProfile: unknown }).foodProfile,
    ).toEqual(body);
  });
});

describe('places (dev stand-in)', () => {
  it('suggests, resolves and reverse-geocodes', async () => {
    const sug = await call<{ placeId: string }[]>(
      'GET',
      `/places/autocomplete?q=bodak&session=${SESSION}`,
      ids.users.rahul,
    );
    expect(sug.body).toEqual([
      { placeId: 'dev_bodakdev', primary: 'Bodakdev', secondary: 'Ahmedabad, Gujarat' },
    ]);
    const details = await call('GET', `/places/dev_bodakdev?session=${SESSION}`, ids.users.rahul);
    expect(details.body).toMatchObject({
      area: 'Bodakdev',
      pincode: '380054',
      serviceArea: { name: 'Ahmedabad West' },
    });
    const sanand = await call('GET', `/places/dev_sanand?session=${SESSION}`, ids.users.rahul);
    expect(sanand.body).toMatchObject({ city: 'Sanand', serviceArea: null });
    const here = await call('GET', '/places/reverse?lat=23.013&lng=72.512', ids.users.rahul);
    expect(here.body).toMatchObject({ area: 'Prahlad Nagar', lat: 23.013 });
  });
});

describe('addresses (G18)', () => {
  it('saves flat and gate notes encrypted and returns them to the owner', async () => {
    const { status, body } = await call<List>('POST', '/me/addresses', ids.users.rahul, home);
    expect(status).toBe(201);
    const saved = body.items.find((a) => a.area === 'Bodakdev')!;
    expect(saved).toMatchObject({
      line1: 'Shaligram Heights, Opp. Bodakdev garden',
      flat: 'B-402, 4th, lift available',
      gateNotes: "Gate 2 · tell guard 'Senzo for B-402'",
      isDefault: false,
      serviceArea: 'Ahmedabad West',
    });
    const row = (await db.select().from(addresses).where(eq(addresses.id, saved.id)).get())!;
    expect(row.flatEnc).not.toContain('B-402');
    expect(row.gateNotesEnc).not.toContain('Gate 2');
  });

  it('makes the first address the default', async () => {
    const { body } = await call<List>('POST', '/me/addresses', ids.users.ananya, {
      lat: 23.013,
      lng: 72.512,
      flat: '12',
      building: 'Sun Residency',
      label: 'home',
    });
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      area: 'Prahlad Nagar',
      isDefault: true,
      gateNotes: null,
    });
  });

  it('refuses a place outside every live area', async () => {
    const { status, body } = await call<{ code: string; detail: string }>(
      'POST',
      '/me/addresses',
      ids.users.rahul,
      { ...home, placeId: 'dev_sanand' },
    );
    expect(status).toBe(422);
    expect(body).toMatchObject({ code: 'OUTSIDE_SERVICE_AREA', detail: "We're not in Sanand yet" });
  });

  it('needs a place or a location', async () => {
    const { placeId: _, ...noPlace } = home;
    expect((await call('POST', '/me/addresses', ids.users.rahul, noPlace)).status).toBe(400);
  });

  it('deletes only your own address, and not one an open booking uses', async () => {
    const list = (await call<List>('GET', '/me/addresses', ids.users.rahul)).body.items;
    const added = list.find((a) => a.area === 'Bodakdev')!;
    expect((await call('DELETE', `/me/addresses/${added.id}`, ids.users.krupa)).status).toBe(404);
    expect(
      (await call('DELETE', `/me/addresses/${ids.addresses.rahulHome}`, ids.users.rahul)).status,
    ).toBe(409);
    expect((await call('DELETE', `/me/addresses/${added.id}`, ids.users.rahul)).status).toBe(204);
  });
});

describe('chef sees flat and gate notes only after accepting', () => {
  it('reveals them on SZ-1052 once accepted', async () => {
    // The seed fixes SZ-1052 to 20 Dec lunch; the address locks 24 h after it.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-15T00:00:00Z'));
    await db
      .update(addresses)
      .set({
        flatEnc: await encryptField(KEY, 'A-11'),
        gateNotesEnc: await encryptField(KEY, 'Gate 1'),
      })
      .where(eq(addresses.id, ids.addresses.krupaHome));
    const path = `/partner/bookings/${ids.bookings.sz1052}`;

    const before = await call<{ address: { flat: string | null; gateNotes: string | null } }>(
      'GET',
      path,
      ids.users.ananya,
    );
    expect(before.body.address).toMatchObject({ flat: null, gateNotes: null });

    const after = await call<{ address: { flat: string | null; gateNotes: string | null } }>(
      'POST',
      `${path}/accept`,
      ids.users.ananya,
      { allergiesAck: true },
    );
    vi.useRealTimers();
    expect(after.body.address).toMatchObject({ flat: 'A-11', gateNotes: 'Gate 1' });
  });
});
