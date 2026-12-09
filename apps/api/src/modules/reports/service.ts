import type { ReportBody } from '@senzo/schemas';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db';
import { bookings, outboxEvents, reports, sosEvents } from '../../db/schema';
import { AppError } from '../../lib/errors';
import { log } from '../../lib/log';
import { getGuestBooking } from '../bookings/service';
import { transition } from '../bookings/transition';

/** Business rules §5: after this the payout can be released and a report comes too late. */
const REPORT_WINDOW_MS = 24 * 3_600_000;

async function ownBooking(db: Db, guestId: string, bookingId: string) {
  const b = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.guestId, guestId)))
    .get();
  if (!b) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  return b;
}

/** G19. Moves the booking to `disputed`, which keeps auto-complete and the payout on hold. */
export async function reportProblem(
  db: Db,
  pepper: string,
  guestId: string,
  bookingId: string,
  body: ReportBody,
  now = Date.now(),
) {
  const b = await ownBooking(db, guestId, bookingId);
  const endedAt =
    b.state === 'completed' ? b.completedAt : b.state === 'no_show' ? b.updatedAt : null;
  if (endedAt !== null && now > endedAt + REPORT_WINDOW_MS) {
    throw new AppError('POLICY_WINDOW_CLOSED', 409, 'Reports close 24 hours after the job');
  }

  await transition(
    db,
    bookingId,
    { type: 'reported' },
    { kind: 'guest', id: guestId },
    {
      now,
      with: [
        db.insert(reports).values({
          // Next SR- number in the same statement; the unique index catches a race.
          code: sql`(SELECT 'SR-' || (COALESCE(MAX(CAST(SUBSTR(code, 4) AS INTEGER)), 2000) + 1) FROM reports)`,
          bookingId,
          reporterId: guestId,
          category: body.category,
          details: body.details || null,
          createdAt: now,
        }),
      ],
    },
  );
  const report = await db
    .select({ code: reports.code })
    .from(reports)
    .where(eq(reports.bookingId, bookingId))
    .orderBy(desc(reports.createdAt))
    .get();
  return {
    code: report!.code,
    booking: await getGuestBooking(db, pepper, guestId, bookingId, now),
  };
}

const SOS_STATES = ['confirmed', 'in_progress', 'completed', 'disputed'];

/** Never blocked by state beyond "this job is happening or just happened". */
export async function raiseSos(
  db: Db,
  userId: string,
  bookingId: string,
  at: { lat?: number; lng?: number },
  now = Date.now(),
) {
  const b = await ownBooking(db, userId, bookingId);
  if (!SOS_STATES.includes(b.state)) {
    throw new AppError('INVALID_TRANSITION', 409, 'SOS is for a job that is on');
  }
  await db.batch([
    db
      .insert(sosEvents)
      .values({ bookingId, userId, lat: at.lat ?? null, lng: at.lng ?? null, at: now }),
    db.insert(outboxEvents).values({ type: 'sos.raised', payload: { bookingId }, createdAt: now }),
  ]);
  log.warn('sos raised', { bookingId });
  return { at: new Date(now).toISOString() };
}
