import type { RescheduleView, Slot } from '@senzo/schemas';
import { and, desc, eq, gt } from 'drizzle-orm';
import type { Db } from '../../db';
import type { bookings } from '../../db/schema';
import { jobOtps, outboxEvents, rescheduleRequests } from '../../db/schema';
import { AppError } from '../../lib/errors';
import { slotStartsAt } from '../../lib/time';
import { assertSlotOpen } from '../availability/service';
import { startWindow } from './otp';
import { canReschedule } from './policy';
import { transition } from './transition';

/** Business rules §4: the original booking stands if the chef doesn't answer in time. */
export const RESCHEDULE_ANSWER_MS = 2 * 3_600_000;

type Request = typeof rescheduleRequests.$inferSelect;

export const latestRequest = (db: Db, bookingId: string) =>
  db
    .select()
    .from(rescheduleRequests)
    .where(eq(rescheduleRequests.bookingId, bookingId))
    .orderBy(desc(rescheduleRequests.createdAt), desc(rescheduleRequests.id))
    .get();

const waiting = (db: Db, bookingId: string, now: number) =>
  db
    .select()
    .from(rescheduleRequests)
    .where(
      and(
        eq(rescheduleRequests.bookingId, bookingId),
        eq(rescheduleRequests.status, 'pending'),
        gt(rescheduleRequests.expiresAt, now),
      ),
    )
    .get();

/** The latest request as the apps show it; an unanswered one turns `expired` after 2 h. */
export function rescheduleView(r: Request | undefined, now: number) {
  if (!r) return null;
  const status: RescheduleView['status'] =
    r.status === 'pending' && now >= r.expiresAt ? 'expired' : r.status;
  return { date: r.date, slot: r.slot, status, expiresAt: new Date(r.expiresAt).toISOString() };
}

type BookingRow = typeof bookings.$inferSelect;

export async function requestReschedule(
  db: Db,
  b: BookingRow,
  to: { date: string; slot: Slot },
  now = Date.now(),
) {
  if (b.state !== 'confirmed') {
    throw new AppError('INVALID_TRANSITION', 409, 'Only an accepted booking can be rescheduled');
  }
  if (!canReschedule(b, now)) {
    throw new AppError(
      'POLICY_WINDOW_CLOSED',
      409,
      'You can reschedule once, up to 48 hours before',
    );
  }
  if (to.date === b.date && to.slot === b.slot) {
    throw new AppError('VALIDATION_FAILED', 400, 'Pick a different time', {
      date: ['Same as now'],
    });
  }
  if (slotStartsAt(to.date, to.slot) <= now) {
    throw new AppError('VALIDATION_FAILED', 400, 'Pick a time in the future', {
      date: ['In the past'],
    });
  }
  if (await waiting(db, b.id, now)) {
    throw new AppError('STATE_CONFLICT', 409, 'A request is already waiting for the chef');
  }
  await assertSlotOpen(db, b.chefId, to.date, to.slot, now);

  await db.batch([
    db.insert(rescheduleRequests).values({
      bookingId: b.id,
      fromDate: b.date,
      fromSlot: b.slot,
      date: to.date,
      slot: to.slot,
      expiresAt: now + RESCHEDULE_ANSWER_MS,
      createdAt: now,
    }),
    db.insert(outboxEvents).values({
      type: 'booking.reschedule_requested',
      payload: { bookingId: b.id, date: to.date, slot: to.slot },
      createdAt: now,
    }),
  ]);
}

async function openRequest(db: Db, bookingId: string, now: number) {
  const r = await waiting(db, bookingId, now);
  if (!r) {
    throw new AppError('STATE_CONFLICT', 409, 'No reschedule request is waiting');
  }
  return r;
}

/** Moves the booking and its start-code window together; the slot index catches a clash. */
export async function acceptReschedule(db: Db, b: BookingRow, chefId: string, now = Date.now()) {
  const r = await openRequest(db, b.id, now);
  await assertSlotOpen(db, b.chefId, r.date, r.slot, now);
  const answered = and(eq(rescheduleRequests.id, r.id), eq(rescheduleRequests.status, 'pending'));
  await transition(
    db,
    b.id,
    { type: 'rescheduled', date: r.date, slot: r.slot, from: `${r.fromDate} ${r.fromSlot}` },
    { kind: 'chef', id: chefId },
    {
      now,
      with: [
        db.update(rescheduleRequests).set({ status: 'accepted', answeredAt: now }).where(answered),
        db
          .update(jobOtps)
          .set(startWindow({ date: r.date, slot: r.slot }))
          .where(and(eq(jobOtps.bookingId, b.id), eq(jobOtps.kind, 'start'))),
      ],
    },
  );
}

export async function declineReschedule(db: Db, bookingId: string, now = Date.now()) {
  const r = await openRequest(db, bookingId, now);
  await db.batch([
    db
      .update(rescheduleRequests)
      .set({ status: 'declined', answeredAt: now })
      .where(eq(rescheduleRequests.id, r.id)),
    db.insert(outboxEvents).values({
      type: 'booking.reschedule_declined',
      payload: { bookingId, date: r.date, slot: r.slot },
      createdAt: now,
    }),
  ]);
}
