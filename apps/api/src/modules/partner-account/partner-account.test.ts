import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seed, type SeedIds } from '../../../seed';
import { createApp } from '../../app';
import { createDb } from '../../db';
import { chefs, sessions, setMenus, users } from '../../db/schema';
import { resumeEndedPauses } from './service';

const db = createDb(env.DB);
const app = createApp();
const NOW = Date.parse('2026-11-22T06:00:00Z');
const DAY = 86_400_000;

const tokenFor = (userId: string) =>
  sign({ sub: userId, sid: `ses_${userId}`, iat: 0, exp: 4_000_000_000 }, env.JWT_SECRET, 'HS256');

async function call<T = { status?: string; pausedUntil?: string | null; code?: string }>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  userId: string,
  body?: unknown,
) {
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
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as T };
}

let ids: SeedIds;
const listedChefIds = async () =>
  (
    (await (await app.request('/v1/chefs?limit=50', {}, env)).json()) as {
      items: { id: string }[];
    }
  ).items.map((c) => c.id);
const statusOf = async (chefId: string) =>
  (await db.select({ s: chefs.status }).from(chefs).where(eq(chefs.id, chefId)).get())!.s;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ({ ids } = await seed(db));
});
afterAll(() => vi.useRealTimers());

describe('pause (C19)', () => {
  it('hides the chef from guests for a week, then resumes on its own', async () => {
    const res = await call('POST', '/v1/partner/pause', ids.users.rohan, { duration: '1w' });
    expect(res.body).toMatchObject({
      status: 'paused',
      pausedUntil: new Date(NOW + 7 * DAY).toISOString(),
    });
    expect(await listedChefIds()).not.toContain(ids.chefs.rohan);

    await resumeEndedPauses(db, NOW + 7 * DAY - 1);
    expect(await statusOf(ids.chefs.rohan)).toBe('paused');
    await resumeEndedPauses(db, NOW + 7 * DAY);
    expect(await statusOf(ids.chefs.rohan)).toBe('live');
    expect(await listedChefIds()).toContain(ids.chefs.rohan);
  });

  it('can pause until turned back on, and resume by hand', async () => {
    const res = await call('POST', '/v1/partner/pause', ids.users.rohan, {
      duration: 'until_resumed',
    });
    expect(res.body.pausedUntil).toBeNull();
    await resumeEndedPauses(db, NOW + 365 * DAY);
    expect(await statusOf(ids.chefs.rohan)).toBe('paused');

    expect((await call('POST', '/v1/partner/resume', ids.users.rohan)).body.status).toBe('live');
    expect((await call('POST', '/v1/partner/resume', ids.users.rohan)).status).toBe(409);
    expect(
      (await call('POST', '/v1/partner/pause', ids.users.rahul, { duration: '1w' })).status,
    ).toBe(403);
  });
});

describe('delete account (C19)', () => {
  it('lists what blocks deletion', async () => {
    const check = await call<{ canDelete: boolean; upcoming: { code: string }[] }>(
      'GET',
      '/v1/partner/account/deletion',
      ids.users.ananya,
    );
    expect(check.body.canDelete).toBe(false);
    expect(check.body.upcoming.map((b) => b.code)).toEqual(
      expect.arrayContaining(['SZ-1048', 'SZ-1051', 'SZ-1052']),
    );
    expect(
      (await call('DELETE', '/v1/partner/account', ids.users.ananya, { confirm: 'DELETE' })).status,
    ).toBe(409);
  });

  it('needs DELETE typed, then erases the profile and signs out everywhere', async () => {
    const before = (await db.select().from(users).where(eq(users.id, ids.users.rohan)).get())!;
    await db
      .insert(sessions)
      .values({ userId: ids.users.rohan, refreshHash: 'x', expiresAt: NOW + DAY });

    expect(
      (await call('DELETE', '/v1/partner/account', ids.users.rohan, { confirm: 'delete' })).status,
    ).toBe(400);
    expect(
      (await call('DELETE', '/v1/partner/account', ids.users.rohan, { confirm: 'DELETE' })).status,
    ).toBe(204);

    const after = (await db.select().from(users).where(eq(users.id, ids.users.rohan)).get())!;
    expect(after).toMatchObject({ status: 'deleted', name: null, deletedAt: NOW });
    expect(after.phoneE164).not.toBe(before.phoneE164);
    expect(
      await db.select().from(users).where(eq(users.phoneE164, before.phoneE164)).get(),
    ).toBeUndefined();
    const live = await db
      .select({ live: setMenus.isLive })
      .from(setMenus)
      .where(eq(setMenus.chefId, ids.chefs.rohan));
    expect(live.every((m) => !m.live)).toBe(true);
    const open = await db.select().from(sessions).where(eq(sessions.userId, ids.users.rohan));
    expect(open.every((s) => s.revokedAt === NOW)).toBe(true);
    expect(await listedChefIds()).not.toContain(ids.chefs.rohan);
  });
});
