import { env } from 'cloudflare:workers';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { kvStore, mediaStore } from '../../lib/media';
import { MAX_PHOTO_BYTES } from './service';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

async function upload(userId: string | null, body: Uint8Array<ArrayBuffer>, type = 'image/jpeg') {
  const headers: Record<string, string> = { 'Content-Type': type };
  if (userId) headers.Authorization = `Bearer ${await tokenFor(userId)}`;
  const res = await app.request('/v1/uploads?kind=dish', { method: 'POST', headers, body }, env);
  return { status: res.status, body: (await res.json()) as { key?: string; code?: string } };
}

async function dishCall(method: 'POST' | 'PATCH', path: string, body: unknown) {
  const res = await app.request(
    `/v1/partner${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${await tokenFor(ids.users.ananya)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    env,
  );
  return {
    status: res.status,
    body: (await res.json()) as { id: string; photoUrl: string | null },
  };
}

let ids: SeedIds;

beforeAll(async () => {
  ({ ids } = await seed(db));
});

describe('POST /v1/uploads', () => {
  it('stores a photo under the user and serves it back', async () => {
    const { status, body } = await upload(ids.users.ananya, JPEG);
    expect(status).toBe(201);
    expect(body.key).toMatch(new RegExp(`^dish/${ids.users.ananya}/[0-9A-Z]{26}\\.jpg$`));

    const res = await app.request(`/v1/media/${body.key}`, {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
  });

  it('needs a login', async () => {
    expect((await upload(null, JPEG)).status).toBe(401);
  });

  it("refuses a file that isn't the type it claims", async () => {
    const res = await upload(ids.users.ananya, PNG, 'image/jpeg');
    expect(res).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_MEDIA' } });
    expect((await upload(ids.users.ananya, JPEG, 'application/pdf')).status).toBe(415);
  });

  it('refuses photos over 2 MB', async () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(JPEG);
    expect(await upload(ids.users.ananya, big)).toMatchObject({
      status: 413,
      body: { code: 'PAYLOAD_TOO_LARGE' },
    });
  });

  it('serves nothing outside the public kinds', async () => {
    expect((await app.request('/v1/media/kyc/someone/x.jpg', {}, env)).status).toBe(404);
    expect((await app.request('/v1/media/dish/../x.jpg', {}, env)).status).toBe(404);
  });
});

describe('dish photos (C03, G07)', () => {
  const dish = { name: 'Methi Thepla', course: 'Snack', foodType: 'veg' };

  it("won't attach someone else's photo", async () => {
    const theirs = (await upload(ids.users.meera, JPEG)).body.key!;
    expect((await dishCall('POST', '/dishes', { ...dish, photoKey: theirs })).status).toBe(400);
  });

  it('attaches a photo, replaces it and deletes the old one', async () => {
    const first = (await upload(ids.users.ananya, JPEG)).body.key!;
    const added = await dishCall('POST', '/dishes', { ...dish, photoKey: first });
    expect(added.status).toBe(201);
    expect(added.body.photoUrl).toBe(`/v1/media/${first}`);

    const second = (await upload(ids.users.ananya, PNG, 'image/png')).body.key!;
    const edited = await dishCall('PATCH', `/dishes/${added.body.id}`, {
      ...dish,
      photoKey: second,
    });
    expect(edited.body.photoUrl).toBe(`/v1/media/${second}`);
    expect(await mediaStore(env).exists(first)).toBe(false);

    const kept = await dishCall('PATCH', `/dishes/${added.body.id}`, dish);
    expect(kept.body.photoUrl).toBe(`/v1/media/${second}`);

    const removed = await dishCall('PATCH', `/dishes/${added.body.id}`, {
      ...dish,
      photoKey: null,
    });
    expect(removed.body.photoUrl).toBeNull();
    expect(await mediaStore(env).exists(second)).toBe(false);
  });

  it('shows the photo on the chef profile once approved', async () => {
    const key = (await upload(ids.users.ananya, JPEG)).body.key!;
    await dishCall('POST', '/dishes', {
      name: 'Dal Pakwan',
      course: 'Snack',
      foodType: 'veg',
      photoKey: key,
    });
    const res = await app.request('/v1/chefs/ananya-mehta', {}, env);
    const profile = (await res.json()) as {
      specialties: { name: string; photoUrl: string | null }[];
    };
    expect(profile.specialties.find((s) => s.name === 'Dal Pakwan')?.photoUrl).toBe(
      `/v1/media/${key}`,
    );
    expect(profile.specialties.find((s) => s.name === 'Khandvi Tacos')?.photoUrl).toBeNull();
  });
});

describe('KV media store', () => {
  it('round-trips bytes and content type, and reports deletes', async () => {
    const store = kvStore(env.MEDIA_KV!);
    await store.put('dish/test/round.jpg', JPEG, 'image/jpeg');
    expect(await store.exists('dish/test/round.jpg')).toBe(true);
    const hit = (await store.get('dish/test/round.jpg'))!;
    expect(hit.contentType).toBe('image/jpeg');
    expect(new Uint8Array(await new Response(hit.body).arrayBuffer())).toEqual(JPEG);
    await store.delete('dish/test/round.jpg');
    expect(await store.exists('dish/test/round.jpg')).toBe(false);
    expect(await store.get('dish/test/round.jpg')).toBeNull();
  });
});
