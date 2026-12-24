import type { BookingListQuery, BookingScope, BookingState, Slot } from '@senzo/schemas';
import type { Db } from '../../db';
import type { Bindings } from '../../env';
import { AppError } from '../../lib/errors';
import { POLICY } from '../../config/policy';
import { slotStartsAt } from '../../lib/time';
import { dueOtpKind, jobOtpCode } from './otp';
import { canReschedule, cancellationOutcome } from './policy';
import { latestRequest, requestReschedule, rescheduleView } from './reschedule';
import * as repo from './repo';
import { transition } from './transition';
import { refundStatements, sendRefund } from '../payments/refunds';
import * as reviews from '../reviews/service';

type SummaryRow = Awaited<ReturnType<typeof repo.guestBookings>>[number];

const ACTIVE: BookingState[] = ['requested', 'confirmed', 'in_progress'];
/** Shown under "coming up" until their slot passes, so the guest sees the refund (G11, G17). */
const ENDED_EARLY: BookingState[] = ['declined', 'cancelled'];

export function scopeOf(state: BookingState, startsAt: number, now: number): BookingScope {
  if (ACTIVE.includes(state)) return 'upcoming';
  if (ENDED_EARLY.includes(state) && startsAt > now) return 'upcoming';
  return 'past';
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

async function toSummary(row: SummaryRow, pepper: string) {
  const b = row.booking;
  const otpKind = dueOtpKind(b.state, b.subStatus);
  return {
    id: b.id,
    code: b.code,
    state: b.state,
    subStatus: b.subStatus,
    date: b.date,
    slot: b.slot,
    startsAt: new Date(slotStartsAt(b.date, b.slot)).toISOString(),
    guests: b.guests,
    chef: { id: b.chefId, slug: row.chefSlug, displayName: row.chefName, figure: row.chefFigure },
    menuName: row.menuName,
    totalPaise: b.totalPaise,
    reviewed: row.guestReviewed,
    otp: otpKind ? { kind: otpKind, code: await jobOtpCode(pepper, b.id, otpKind) } : null,
  };
}

const encodeCursor = (offset: number) => btoa(String(offset)).replace(/=+$/, '');
function decodeCursor(cursor: string) {
  let offset: number;
  try {
    offset = Number(atob(cursor));
  } catch {
    offset = NaN;
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new AppError('VALIDATION_FAILED', 400, 'Bad cursor', { cursor: ['Bad cursor'] });
  }
  return offset;
}

/** Upcoming soonest first; past most recent first. */
export async function listGuestBookings(
  db: Db,
  pepper: string,
  guestId: string,
  q: BookingListQuery,
  now = Date.now(),
) {
  const rows = (await repo.guestBookings(db, guestId))
    .map((row) => ({ row, startsAt: slotStartsAt(row.booking.date, row.booking.slot) }))
    .filter(({ row, startsAt }) => scopeOf(row.booking.state, startsAt, now) === q.scope)
    .sort((a, b) =>
      q.scope === 'upcoming'
        ? a.startsAt - b.startsAt || a.row.booking.id.localeCompare(b.row.booking.id)
        : b.startsAt - a.startsAt || b.row.booking.id.localeCompare(a.row.booking.id),
    );

  const offset = q.cursor ? decodeCursor(q.cursor) : 0;
  const page = rows.slice(offset, offset + q.limit);
  return {
    items: await Promise.all(page.map(({ row }) => toSummary(row, pepper))),
    nextCursor: offset + q.limit < rows.length ? encodeCursor(offset + q.limit) : null,
  };
}

export async function getGuestBooking(
  db: Db,
  pepper: string,
  guestId: string,
  bookingId: string,
  now = Date.now(),
) {
  const row = await repo.guestBooking(db, guestId, bookingId);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  const b = row.booking;
  return {
    ...(await toSummary(row, pepper)),
    foodRule: b.foodRule,
    groceriesBy: b.groceriesBy,
    etaMinutes: b.subStatus === 'on_the_way' ? b.etaMinutes : null,
    onTheWayAt: b.subStatus === 'on_the_way' ? iso(row.onTheWayAt) : null,
    startedAt: iso(b.startedAt),
    doneAt: iso(b.doneAt),
    completedAt: iso(b.completedAt),
    cancelledBy: b.cancelledBy,
    myReview: await reviews.myReview(db, b.id),
    canReschedule: b.state === 'confirmed' && canReschedule(b, now),
    reschedule: rescheduleView(await latestRequest(db, b.id), now),
    address: { label: row.address.label, line1: row.address.line1, area: row.address.area },
    items: row.items,
    price: {
      menuTotalPaise: b.menuTotalPaise,
      convenienceFeePaise: b.convenienceFeePaise,
      feeGstPaise: b.feeGstPaise,
      processingFeePaise: b.processingFeePaise,
      promoPaise: b.promoPaise,
      walletPaise: b.walletPaise,
      totalPaise: b.totalPaise,
    },
  };
}

const CANCELLABLE: BookingState[] = ['requested', 'confirmed'];

async function cancellable(db: Db, guestId: string, bookingId: string, now: number) {
  const row = await repo.guestBooking(db, guestId, bookingId);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  const b = row.booking;
  if (!CANCELLABLE.includes(b.state)) {
    throw new AppError('INVALID_TRANSITION', 409, `A ${b.state} booking can't be cancelled`);
  }
  return { b, outcome: cancellationOutcome(b, 'guest', now) };
}

/** G16. The same policy call as the cancel itself, so the number shown is the number refunded. */
export async function cancellationQuote(
  db: Db,
  guestId: string,
  bookingId: string,
  now = Date.now(),
) {
  const { b, outcome } = await cancellable(db, guestId, bookingId, now);
  const slot = slotStartsAt(b.date, b.slot);
  return {
    window: outcome.window,
    paidPaise: b.totalPaise,
    refund: outcome.refund,
    fullRefundUntil: new Date(slot - POLICY.fullRefundBeforeMs).toISOString(),
    halfRefundUntil: new Date(slot - POLICY.halfRefundBeforeMs).toISOString(),
  };
}

export async function cancelBooking(
  env: Bindings,
  db: Db,
  guestId: string,
  bookingId: string,
  reason: string | undefined,
  now = Date.now(),
) {
  const { outcome } = await cancellable(db, guestId, bookingId, now);
  const refund = await refundStatements(db, bookingId, 'guest', now);
  await transition(
    db,
    bookingId,
    { type: 'guest_cancelled', reason },
    { kind: 'guest', id: guestId },
    { now, with: refund.statements },
  );
  await sendRefund(env, db, refund.refundId);
  return {
    booking: await getGuestBooking(db, env.OTP_PEPPER, guestId, bookingId),
    refund: outcome.refund,
  };
}

/** G16. The chef has 2 h to accept; until then the booking keeps its time. */
export async function rescheduleBooking(
  db: Db,
  pepper: string,
  guestId: string,
  bookingId: string,
  to: { date: string; slot: Slot },
  now = Date.now(),
) {
  const row = await repo.guestBooking(db, guestId, bookingId);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  await requestReschedule(db, row.booking, to, now);
  return getGuestBooking(db, pepper, guestId, bookingId, now);
}
