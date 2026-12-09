import { and, asc, count, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { Db } from '../../db';
import {
  bookings,
  chefs,
  menuRequests,
  notifications,
  outboxEvents,
  proposals,
  requestInvites,
  users,
} from '../../db/schema';

export const unpublished = (db: Db, limit: number) =>
  db
    .select({ id: outboxEvents.id, type: outboxEvents.type, payload: outboxEvents.payload })
    .from(outboxEvents)
    .where(isNull(outboxEvents.publishedAt))
    .orderBy(asc(outboxEvents.id))
    .limit(limit);

export const bookingContexts = (db: Db, ids: string[]) =>
  db
    .select({
      id: bookings.id,
      code: bookings.code,
      date: bookings.date,
      slot: bookings.slot,
      etaMinutes: bookings.etaMinutes,
      cancelledBy: bookings.cancelledBy,
      guestId: bookings.guestId,
      guestName: users.name,
      chefUserId: chefs.userId,
      chefName: chefs.displayName,
    })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.guestId))
    .innerJoin(chefs, eq(chefs.id, bookings.chefId))
    .where(inArray(bookings.id, ids));

/** Newest first; ULID ids sort by creation time, so the cursor is the last id seen. */
export const page = (db: Db, userId: string, before: string | undefined, limit: number) =>
  db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.channel, 'in_app'),
        before ? lt(notifications.id, before) : undefined,
      ),
    )
    .orderBy(desc(notifications.id))
    .limit(limit + 1);

export const unreadCount = (db: Db, userId: string) =>
  db
    .select({ n: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.channel, 'in_app'),
        isNull(notifications.readAt),
      ),
    );

export async function requestContexts(db: Db, requestIds: string[]) {
  const [requests, invites, chefNames] = await db.batch([
    db
      .select({
        id: menuRequests.id,
        code: menuRequests.code,
        occasion: menuRequests.occasion,
        guests: menuRequests.guests,
        date: menuRequests.date,
        slot: menuRequests.slot,
        guestId: menuRequests.guestId,
      })
      .from(menuRequests)
      .where(inArray(menuRequests.id, requestIds)),
    db
      .select({ requestId: requestInvites.requestId, chefUserId: chefs.userId })
      .from(requestInvites)
      .innerJoin(chefs, eq(chefs.id, requestInvites.chefId))
      .where(inArray(requestInvites.requestId, requestIds)),
    db
      .select({ requestId: proposals.requestId, chefId: proposals.chefId, name: chefs.displayName })
      .from(proposals)
      .innerJoin(chefs, eq(chefs.id, proposals.chefId))
      .where(inArray(proposals.requestId, requestIds)),
  ]);
  return { requests, invites, chefNames };
}
