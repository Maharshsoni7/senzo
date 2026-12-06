import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { beforeAll, describe, expect, it } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { buildData } from '../../../seed/data';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { bookings, chefs, reviews } from '../../db/schema';

const db = createDb(env.DB);
const app = createApp();

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  userId: string,
  body?: unknown,
) {
  const res = await app.request(
    `/v1${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${await tokenFor(userId)}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  );
  return { status: res.status, body: (await res.json()) as T };
}

let ids: SeedIds;
let done: string;

beforeAll(async () => {
  ({ ids } = await seed(db));
  const template = buildData(ids).bookings.find((b) => b.code === 'SZ-1042')!;
  const [row] = await db
    .insert(bookings)
    .values({ ...template, id: undefined, code: 'SZ-R1', date: '2026-11-20', state: 'completed' })
    .returning();
  done = row!.id;
});

describe('POST /v1/bookings/:id/review (G13)', () => {
  it('only works on a finished booking', async () => {
    const res = await call('POST', `/bookings/${ids.bookings.sz1051}/review`, ids.users.rahul, {
      stars: 5,
    });
    expect(res).toMatchObject({ status: 409, body: { code: 'STATE_CONFLICT' } });
  });

  it("is 404 for someone else's booking", async () => {
    expect(
      (await call('POST', `/bookings/${done}/review`, ids.users.krupa, { stars: 5 })).status,
    ).toBe(404);
  });

  it("saves the review and moves the chef's average", async () => {
    const res = await call('POST', `/bookings/${done}/review`, ids.users.rahul, {
      stars: 4,
      text: 'Lovely undhiyu',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ stars: 4 });

    const chef = (await db.select().from(chefs).where(eq(chefs.id, ids.chefs.ananya)).get())!;
    expect(chef.ratingCount).toBe(127);
    expect(chef.ratingAvg).toBeCloseTo((4.9 * 126 + 4) / 127, 6);

    const detail = await call<{ myReview: { stars: number } | null }>(
      'GET',
      `/bookings/${done}`,
      ids.users.rahul,
    );
    expect(detail.body.myReview).toEqual({ stars: 4 });

    const pub = await app.request(`/v1/chefs/${ids.chefs.ananya}/reviews?limit=5`, {}, env);
    const list = (await pub.json()) as { items: { text: string | null }[] };
    expect(list.items.map((r) => r.text)).toContain('Lovely undhiyu');
  });

  it('takes one review per booking', async () => {
    const again = await call('POST', `/bookings/${done}/review`, ids.users.rahul, { stars: 1 });
    expect(again).toMatchObject({ status: 409, body: { detail: 'Already rated' } });
  });

  it('validates stars', async () => {
    expect(
      (await call('POST', `/bookings/${done}/review`, ids.users.rahul, { stars: 6 })).status,
    ).toBe(400);
  });
});

describe('POST /v1/partner/bookings/:id/rate-guest (C15)', () => {
  const rating = {
    stars: 3,
    tags: ['kitchen_not_ready', 'friendly'],
    note: 'Gas was off',
    doNotMatch: true,
  };

  it('rejects unknown tags', async () => {
    const res = await call('POST', `/partner/bookings/${done}/rate-guest`, ids.users.ananya, {
      ...rating,
      tags: ['messy'],
    });
    expect(res.status).toBe(400);
  });

  it("is only for the booking's chef", async () => {
    const res = await call('POST', `/partner/bookings/${done}/rate-guest`, ids.users.meera, rating);
    expect(res.status).toBe(404);
  });

  it('saves a private rating and marks the guest rated', async () => {
    const res = await call(
      'POST',
      `/partner/bookings/${done}/rate-guest`,
      ids.users.ananya,
      rating,
    );
    expect(res.status).toBe(201);

    const row = (await db
      .select()
      .from(reviews)
      .where(eq(reviews.id, (res.body as { id: string }).id))
      .get())!;
    expect(row).toMatchObject({
      authorSide: 'chef',
      isPrivate: true,
      doNotMatch: true,
      tags: ['kitchen_not_ready', 'friendly'],
      text: 'Gas was off',
    });

    const detail = await call<{ guestRated: boolean }>(
      'GET',
      `/partner/bookings/${done}`,
      ids.users.ananya,
    );
    expect(detail.body.guestRated).toBe(true);
    expect(
      (await call('POST', `/partner/bookings/${done}/rate-guest`, ids.users.ananya, rating)).status,
    ).toBe(409);
  });

  it('never shows the chef rating to the guest or the public', async () => {
    const detail = await call<{ myReview: { stars: number } | null }>(
      'GET',
      `/bookings/${done}`,
      ids.users.rahul,
    );
    expect(detail.body.myReview).toEqual({ stars: 4 });
    const pub = await app.request(`/v1/chefs/${ids.chefs.ananya}/reviews?limit=50`, {}, env);
    const list = (await pub.json()) as { items: { text: string | null }[] };
    expect(list.items.map((r) => r.text)).not.toContain('Gas was off');
  });
});
