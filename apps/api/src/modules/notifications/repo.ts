import { and, asc, count, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { Db } from '../../db';
import { bookings, chefs, notifications, outboxEvents, users } from '../../db/schema';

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
