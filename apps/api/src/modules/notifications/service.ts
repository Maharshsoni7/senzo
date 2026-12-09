import type { NotificationListQuery, Slot } from '@senzo/schemas';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from '../../db';
import { notifications, outboxEvents } from '../../db/schema';
import { shortName } from '../discovery/service';
import { messagesFor, requestMessagesFor } from './copy';
import * as repo from './repo';

/** Keeps one cron run well inside the 10 ms CPU and 50-query limits. */
const PER_RUN = 50;

type Payload = {
  bookingId?: string;
  requestId?: string;
  chefId?: string;
  reminder?: string;
  date?: string;
  slot?: Slot;
};

/**
 * Cron, every minute: turns new outbox rows into in-app notifications and marks them published
 * in the same batch, so a crash mid-run redoes the whole run instead of half of it.
 */
export async function dispatchOutbox(db: Db, now = Date.now()) {
  const events = await repo.unpublished(db, PER_RUN);
  if (events.length === 0) return 0;

  const bookingIds = [
    ...new Set(
      events.map((e) => (e.payload as Payload).bookingId).filter((id) => id !== undefined),
    ),
  ];
  const contexts = new Map(
    (bookingIds.length ? await repo.bookingContexts(db, bookingIds) : []).map((b) => [b.id, b]),
  );

  const requestIds = [
    ...new Set(
      events.map((e) => (e.payload as Payload).requestId).filter((id) => id !== undefined),
    ),
  ];
  const req = requestIds.length ? await repo.requestContexts(db, requestIds) : null;

  const rows: (typeof notifications.$inferInsert)[] = [];
  const push = (
    userId: string,
    event: string,
    m: { title: string; body: string; deepLink: string },
  ) =>
    rows.push({
      userId,
      event,
      title: m.title,
      body: m.body,
      deepLink: m.deepLink,
      channel: 'in_app',
      sentAt: now,
      createdAt: now,
    });

  for (const e of events) {
    const payload = e.payload as Payload;
    const r = payload.requestId ? req?.requests.find((x) => x.id === payload.requestId) : undefined;
    if (r && req) {
      const sent = req.chefNames.filter((p) => p.requestId === r.id);
      const extra = {
        chefName: sent.find((p) => p.chefId === payload.chefId)?.name,
        replies: sent.length,
      };
      for (const m of requestMessagesFor(e.type, r, extra)) {
        if (m.to === 'guest') push(r.guestId, e.type, m);
        else {
          for (const i of req.invites.filter((x) => x.requestId === r.id)) {
            push(i.chefUserId, e.type, m);
          }
        }
      }
      continue;
    }
    const b = payload.bookingId ? contexts.get(payload.bookingId) : undefined;
    if (!b) continue;
    const ctx = { ...b, guestName: shortName(b.guestName) };
    for (const m of messagesFor(e.type, ctx, payload)) {
      push(m.to === 'guest' ? b.guestId : b.chefUserId, e.type, m);
    }
  }

  const statements: BatchItem<'sqlite'>[] = [
    db
      .update(outboxEvents)
      .set({ publishedAt: now })
      .where(
        inArray(
          outboxEvents.id,
          events.map((e) => e.id),
        ),
      ),
  ];
  // D1 allows 100 bound parameters per statement; a row binds up to 11.
  for (let i = 0; i < rows.length; i += 8) {
    statements.push(db.insert(notifications).values(rows.slice(i, i + 8)));
  }
  await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return rows.length;
}

export async function listNotifications(db: Db, userId: string, q: NotificationListQuery) {
  const [rows, [unread]] = await db.batch([
    repo.page(db, userId, q.cursor, q.limit),
    repo.unreadCount(db, userId),
  ]);
  const items = rows.slice(0, q.limit);
  return {
    items: items.map((n) => ({
      id: n.id,
      event: n.event,
      title: n.title,
      body: n.body,
      deepLink: n.deepLink,
      createdAt: new Date(n.createdAt).toISOString(),
      read: n.readAt !== null,
    })),
    nextCursor: rows.length > q.limit ? items.at(-1)!.id : null,
    unread: unread?.n ?? 0,
  };
}

export async function markRead(
  db: Db,
  userId: string,
  ids: string[] | undefined,
  now = Date.now(),
) {
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        ids ? inArray(notifications.id, ids) : undefined,
      ),
    );
  const [row] = await repo.unreadCount(db, userId);
  return { unread: row?.n ?? 0 };
}
