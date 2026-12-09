import { and, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import type { Db } from '../../db';
import { bookings, chefs, dishes, outboxEvents, sessions, setMenus, users } from '../../db/schema';
import type { Bindings } from '../../env';
import { AppError } from '../../lib/errors';
import { log } from '../../lib/log';
import { mediaStore } from '../../lib/media';
import { chefEarningsPaise } from '../bookings/policy';

const WEEK = 7 * 24 * 3_600_000;
const PAUSE_MS = { '1w': WEEK, '2w': 2 * WEEK, until_resumed: null } as const;

/** Jobs the chef still has to do or decline. */
const UPCOMING = ['requested', 'confirmed', 'in_progress'] as const;
/** Ran, but the payout hasn't gone out. */
const UNPAID = ['completed', 'disputed', 'no_show'] as const;

async function chefRow(db: Db, chefId: string) {
  return (await db.select().from(chefs).where(eq(chefs.id, chefId)).get())!;
}

/** Business rules §7: hidden from the rail; accepted bookings stay. */
export async function pause(
  db: Db,
  chefId: string,
  duration: keyof typeof PAUSE_MS,
  now = Date.now(),
) {
  const chef = await chefRow(db, chefId);
  if (chef.status !== 'live' && chef.status !== 'paused') {
    throw new AppError('STATE_CONFLICT', 409, 'Only a live profile can take a break');
  }
  const span = PAUSE_MS[duration];
  await db.batch([
    db
      .update(chefs)
      .set({ status: 'paused', pausedUntil: span === null ? null : now + span })
      .where(eq(chefs.id, chefId)),
    db.insert(outboxEvents).values({ type: 'chef.paused', payload: { chefId }, createdAt: now }),
  ]);
}

export async function resume(db: Db, chefId: string) {
  const chef = await chefRow(db, chefId);
  if (chef.status !== 'paused') throw new AppError('STATE_CONFLICT', 409, 'You are not paused');
  await db.update(chefs).set({ status: 'live', pausedUntil: null }).where(eq(chefs.id, chefId));
}

/** Cron: back to live once a 1- or 2-week break ends. */
export const resumeEndedPauses = (db: Db, now = Date.now()) =>
  db
    .update(chefs)
    .set({ status: 'live', pausedUntil: null })
    .where(
      and(eq(chefs.status, 'paused'), isNotNull(chefs.pausedUntil), lte(chefs.pausedUntil, now)),
    );

export async function deletionCheck(db: Db, chefId: string) {
  const rows = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.chefId, chefId), inArray(bookings.state, [...UPCOMING, ...UNPAID])));
  const upcoming = rows
    .filter((b) => (UPCOMING as readonly string[]).includes(b.state))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({ code: b.code, date: b.date }));
  const pendingPayoutPaise = rows
    .filter((b) => (UNPAID as readonly string[]).includes(b.state))
    .reduce((sum, b) => sum + chefEarningsPaise(b, null), 0);
  return {
    canDelete: upcoming.length === 0 && pendingPayoutPaise === 0,
    upcoming,
    pendingPayoutPaise,
  };
}

/**
 * Business rules §7: only with no upcoming jobs and nothing still to be paid. The profile,
 * menus and photos go; bookings, invoices and ledger rows stay for the law. The phone number
 * is replaced so it is erased and can sign up again as a new account.
 */
export async function deleteAccount(
  db: Db,
  env: Pick<Bindings, 'MEDIA' | 'MEDIA_KV'>,
  userId: string,
  chefId: string,
  now = Date.now(),
) {
  const check = await deletionCheck(db, chefId);
  if (!check.canDelete) {
    throw new AppError('STATE_CONFLICT', 409, 'Finish your upcoming jobs and payouts first');
  }
  const photos = await db
    .select({ key: dishes.photoKey })
    .from(dishes)
    .where(and(eq(dishes.chefId, chefId), isNotNull(dishes.photoKey)));

  await db.batch([
    db
      .update(chefs)
      .set({ status: 'suspended', pausedUntil: null, bio: null, headline: null })
      .where(eq(chefs.id, chefId)),
    db.update(setMenus).set({ isLive: false }).where(eq(setMenus.chefId, chefId)),
    db.update(dishes).set({ photoKey: null }).where(eq(dishes.chefId, chefId)),
    db
      .update(users)
      .set({
        status: 'deleted',
        deletedAt: now,
        name: null,
        email: null,
        phoneE164: `deleted:${userId}`,
      })
      .where(eq(users.id, userId)),
    db.update(sessions).set({ revokedAt: now }).where(eq(sessions.userId, userId)),
  ]);

  const store = mediaStore(env);
  for (const { key } of photos) {
    await store.delete(key!).catch(() => log.warn('photo not deleted', { chefId }));
  }
}
