import type { OpenThreadBody } from '@senzo/schemas';
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db';
import {
  bookings,
  chefs,
  menuRequests,
  messages,
  outboxEvents,
  proposals,
  threads,
  users,
} from '../../db/schema';
import { AppError } from '../../lib/errors';
import { slotStartsAt } from '../../lib/time';
import { shortName } from '../discovery/service';

const PAGE = 50;
/** Chat stays open as long as the chef can see the address (business rules §3). */
const OPEN_AFTER_JOB_MS = 24 * 3_600_000;
const CHAT_STATES = ['confirmed', 'in_progress', 'completed', 'disputed', 'no_show'];

const PHONE = /(?:\+?91[\s-]?)?[6-9]\d(?:[\s-]?\d){8}/g;
const UPI = /[\w.-]{2,}@[a-z]{2,}/i;
const CASH = /\b(cash|nakad|rokda)\b/i;

/** Business rules (G15): numbers never show in chat; UPI ids and cash talk get a warning. */
export function scan(text: string) {
  const warnings: ('phone' | 'upi' | 'cash')[] = [];
  const masked = text.replace(PHONE, () => {
    if (!warnings.includes('phone')) warnings.push('phone');
    return '••••••••••';
  });
  if (UPI.test(masked)) warnings.push('upi');
  if (CASH.test(masked)) warnings.push('cash');
  return { masked, warnings };
}

async function chefUserId(db: Db, chefId: string) {
  return (await db.select({ userId: chefs.userId }).from(chefs).where(eq(chefs.id, chefId)).get())
    ?.userId;
}

async function getOrCreate(db: Db, values: typeof threads.$inferInsert) {
  await db.insert(threads).values(values).onConflictDoNothing();
  const where = values.bookingId
    ? eq(threads.bookingId, values.bookingId)
    : and(eq(threads.requestId, values.requestId!), eq(threads.chefId, values.chefId));
  return (await db.select({ id: threads.id }).from(threads).where(where).get())!.id;
}

export async function openThread(db: Db, userId: string, body: OpenThreadBody) {
  if (body.bookingId) {
    const b = await db.select().from(bookings).where(eq(bookings.id, body.bookingId)).get();
    const chefUser = b ? await chefUserId(db, b.chefId) : undefined;
    if (!b || (b.guestId !== userId && chefUser !== userId)) {
      throw new AppError('NOT_FOUND', 404, 'Booking not found');
    }
    if (b.acceptedAt === null || !CHAT_STATES.includes(b.state)) {
      throw new AppError('STATE_CONFLICT', 409, 'Chat opens once the chef accepts');
    }
    return { id: await getOrCreate(db, { bookingId: b.id, guestId: b.guestId, chefId: b.chefId }) };
  }

  const p = await db
    .select({
      chefId: proposals.chefId,
      requestId: proposals.requestId,
      guestId: menuRequests.guestId,
    })
    .from(proposals)
    .innerJoin(menuRequests, eq(menuRequests.id, proposals.requestId))
    .where(eq(proposals.id, body.proposalId!))
    .get();
  if (!p || (p.guestId !== userId && (await chefUserId(db, p.chefId)) !== userId)) {
    throw new AppError('NOT_FOUND', 404, 'Proposal not found');
  }
  return {
    id: await getOrCreate(db, { requestId: p.requestId, guestId: p.guestId, chefId: p.chefId }),
  };
}

/** The thread as one member sees it; 404 for anyone else. */
async function membership(db: Db, userId: string, threadId: string, now: number) {
  const t = await db
    .select({
      thread: threads,
      chefUserId: chefs.userId,
      chefName: chefs.displayName,
      guestName: users.name,
    })
    .from(threads)
    .innerJoin(chefs, eq(chefs.id, threads.chefId))
    .innerJoin(users, eq(users.id, threads.guestId))
    .where(eq(threads.id, threadId))
    .get();
  if (!t || (t.thread.guestId !== userId && t.chefUserId !== userId)) {
    throw new AppError('NOT_FOUND', 404, 'Chat not found');
  }
  const asGuest = t.thread.guestId === userId;

  let title: string;
  let canSend: boolean;
  if (t.thread.bookingId) {
    const b = (await db.select().from(bookings).where(eq(bookings.id, t.thread.bookingId)).get())!;
    const jobEnd = b.completedAt ?? slotStartsAt(b.date, b.slot);
    title = b.code;
    canSend = CHAT_STATES.includes(b.state) && now < jobEnd + OPEN_AFTER_JOB_MS;
  } else {
    const r = (await db
      .select({ code: menuRequests.code, date: menuRequests.date })
      .from(menuRequests)
      .where(eq(menuRequests.id, t.thread.requestId!))
      .get())!;
    title = r.code;
    canSend = now < slotStartsAt(r.date, 'late');
  }

  return {
    thread: {
      id: threadId,
      subject: t.thread.bookingId ? ('booking' as const) : ('proposal' as const),
      otherName: asGuest ? t.chefName : shortName(t.guestName),
      title,
      canSend,
    },
  };
}

const view = (m: typeof messages.$inferSelect, userId: string) => ({
  id: m.id,
  mine: m.senderId === userId,
  kind: m.kind,
  body: m.body,
  createdAt: new Date(m.createdAt).toISOString(),
  read: m.readAt !== null,
});

/** The latest page, or only what came after `after` when polling; reading marks the other side's messages read. */
export async function listMessages(
  db: Db,
  userId: string,
  threadId: string,
  after: string | undefined,
  now = Date.now(),
) {
  const { thread } = await membership(db, userId, threadId, now);
  // rowid follows insert order; ULIDs made in the same millisecond don't, so a poll could skip one.
  const rows = after
    ? await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.threadId, threadId),
            sql`rowid > (SELECT rowid FROM messages WHERE id = ${after})`,
          ),
        )
        .orderBy(asc(sql`rowid`))
        .limit(PAGE)
    : (
        await db
          .select()
          .from(messages)
          .where(eq(messages.threadId, threadId))
          .orderBy(desc(sql`rowid`))
          .limit(PAGE)
      ).reverse();
  await db
    .update(messages)
    .set({ readAt: now })
    .where(
      and(eq(messages.threadId, threadId), ne(messages.senderId, userId), isNull(messages.readAt)),
    );
  return { thread, items: rows.map((m) => view(m, userId)) };
}

export async function sendMessage(
  db: Db,
  userId: string,
  threadId: string,
  text: string,
  now = Date.now(),
) {
  const { thread } = await membership(db, userId, threadId, now);
  if (!thread.canSend) throw new AppError('STATE_CONFLICT', 409, 'This chat is closed');
  const { masked, warnings } = scan(text);
  const [[row]] = await db.batch([
    db
      .insert(messages)
      .values({
        threadId,
        senderId: userId,
        kind: 'text',
        body: masked,
        flags: Object.fromEntries(warnings.map((w) => [w, true])),
        createdAt: now,
      })
      .returning(),
    db
      .insert(outboxEvents)
      .values({ type: 'message.created', payload: { threadId }, createdAt: now }),
  ]);
  return { message: view(row!, userId), warnings };
}
