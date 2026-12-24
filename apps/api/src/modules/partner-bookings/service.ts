import type {
  BookingState,
  PartnerBookingListQuery,
  PartnerBookingScope,
  PartnerJobOutcome,
  Slot,
} from '@senzo/schemas';
import { JOB_OTP } from '../../config/policy';
import type { Db } from '../../db';
import { jobChecks } from '../../db/schema';
import * as reviews from '../reviews/service';
import type { Bindings } from '../../env';
import { AppError } from '../../lib/errors';
import { decryptField } from '../../lib/crypto';
import { distanceKm } from '../../lib/geo';
import { log } from '../../lib/log';
import { slotStartsAt } from '../../lib/time';
import { arrivalAt, NO_SHOW_WAIT } from '../bookings/machine';
import { chefEarningsPaise } from '../bookings/policy';
import { checkJobOtp, finishWindow, jobOtpInsert, startWindow } from '../bookings/otp';
import { JOB_DONE, signalBooking } from '../bookings/signals';
import {
  acceptReschedule,
  declineReschedule,
  latestRequest,
  rescheduleView,
} from '../bookings/reschedule';
import { transition } from '../bookings/transition';
import { shortName } from '../discovery/service';
import { refundStatements, sendRefund } from '../payments/refunds';
import * as repo from './repo';

type Row = Awaited<ReturnType<typeof repo.chefBookings>>[number];
type Extras = Awaited<ReturnType<typeof repo.bookingExtras>>;

const ACCEPT_WINDOW_MS = 2 * 3_600_000;
const UPCOMING: BookingState[] = ['confirmed', 'in_progress'];
/** Flagged, not blocked (business rules §3); job_checks keeps the distance for ops. */
const ARRIVAL_FLAG_METRES = 300;

export function partnerScopeOf(state: BookingState): PartnerBookingScope {
  if (state === 'requested') return 'requests';
  return UPCOMING.includes(state) ? 'upcoming' : 'past';
}

export function outcomeOf(state: BookingState): PartnerJobOutcome | null {
  if (partnerScopeOf(state) !== 'past') return null;
  if (state === 'no_show') return 'no_show';
  return ['cancelled', 'declined', 'refunded'].includes(state) ? 'cancelled' : 'completed';
}

/** Street and coordinates once accepted, until 24 h after the job. */
export function addressUnlocked(
  b: Pick<Row['booking'], 'acceptedAt' | 'state' | 'completedAt' | 'date' | 'slot'>,
  now: number,
) {
  if (b.acceptedAt === null || ['cancelled', 'declined'].includes(b.state)) return false;
  const jobEnd = b.completedAt ?? slotStartsAt(b.date, b.slot);
  return now < jobEnd + JOB_OTP.addressVisibleAfterJobMs;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function toSummary(row: Row, extras: Extras) {
  const b = row.booking;
  return {
    id: b.id,
    code: b.code,
    state: b.state,
    subStatus: b.subStatus,
    date: b.date,
    slot: b.slot,
    startsAt: new Date(slotStartsAt(b.date, b.slot)).toISOString(),
    arriveBy: new Date(arrivalAt(b)).toISOString(),
    acceptBy:
      b.state === 'requested' && row.requestedAt !== null
        ? new Date(row.requestedAt + ACCEPT_WINDOW_MS).toISOString()
        : null,
    guests: b.guests,
    guestName: shortName(row.guestName),
    area: row.area,
    menuName: row.menuName,
    foodRule: b.foodRule,
    menuTotalPaise: b.menuTotalPaise,
    feesPaise: b.platformFeePaise + b.platformFeeGstPaise,
    earningsPaise: chefEarningsPaise(b, extras.cancelledAt.get(b.id) ?? null),
    tipPaise: extras.tips.get(b.id) ?? 0,
    guestStars: extras.stars.get(b.id) ?? null,
    outcome: outcomeOf(b.state),
    rescheduleAsked: extras.rescheduleAsked.has(b.id),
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

/** Requests by answer deadline, upcoming soonest first, past most recent first. */
export async function listChefBookings(db: Db, chefId: string, q: PartnerBookingListQuery) {
  const startsAt = (r: Row) => slotStartsAt(r.booking.date, r.booking.slot);
  const rows = (await repo.chefBookings(db, chefId))
    .filter((r) => partnerScopeOf(r.booking.state) === q.scope)
    .filter((r) => !q.outcome || outcomeOf(r.booking.state) === q.outcome)
    .sort((a, b) => {
      if (q.scope === 'requests') return (a.requestedAt ?? 0) - (b.requestedAt ?? 0);
      const byTime = startsAt(a) - startsAt(b) || a.booking.id.localeCompare(b.booking.id);
      return q.scope === 'past' ? -byTime : byTime;
    });
  const offset = q.cursor ? decodeCursor(q.cursor) : 0;
  const page = rows.slice(offset, offset + q.limit);
  const extras = await repo.bookingExtras(
    db,
    page.map((r) => r.booking.id),
  );
  return {
    items: page.map((r) => toSummary(r, extras)),
    nextCursor: offset + q.limit < rows.length ? encodeCursor(offset + q.limit) : null,
  };
}

async function load(db: Db, chefId: string, bookingId: string) {
  const row = await repo.chefBooking(db, chefId, bookingId);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  return row;
}

type FieldKey = Pick<Bindings, 'FIELD_ENC_KEY'>;

const reveal = (env: FieldKey, sealed: string | null, show: boolean) =>
  show && sealed !== null ? decryptField(env.FIELD_ENC_KEY, sealed) : null;

export async function getChefBooking(
  db: Db,
  env: FieldKey,
  chefId: string,
  bookingId: string,
  now = Date.now(),
) {
  const row = await load(db, chefId, bookingId);
  const b = row.booking;
  const unlocked = addressUnlocked(b, now);
  const { address: a, profile } = row;
  return {
    ...toSummary(row, await repo.bookingExtras(db, [b.id], now)),
    groceriesBy: b.groceriesBy,
    guestRated: await reviews.guestRated(db, b.id),
    etaMinutes: b.subStatus === 'on_the_way' ? b.etaMinutes : null,
    allergiesAckAt: iso(b.allergiesAckAt),
    startedAt: iso(b.startedAt),
    doneAt: iso(b.doneAt),
    completedAt: iso(b.completedAt),
    atDoorAt: iso(row.atDoorAt),
    reschedule: rescheduleView(await latestRequest(db, b.id), now),
    noShowFrom: b.state === 'confirmed' ? iso(noShowFrom(b, row.atDoorAt)) : null,
    items: row.items,
    foodProfile: {
      allergies: profile?.allergies ?? [],
      jainCount: profile?.rules.jainCount ?? null,
      noOnionGarlic: profile?.rules.noOnionGarlic ?? false,
      notes: profile?.notes ?? null,
    },
    kitchen: row.kitchen,
    address: {
      unlocked,
      area: a.area,
      city: a.city,
      line1: unlocked ? a.line1 : null,
      pincode: unlocked ? a.pincode : null,
      lat: unlocked ? a.lat : null,
      lng: unlocked ? a.lng : null,
      flat: await reveal(env, a.flatEnc, unlocked),
      gateNotes: await reveal(env, a.gateNotesEnc, unlocked),
    },
  };
}

const chef = (chefId: string) => ({ kind: 'chef' as const, id: chefId });

export async function acceptBooking(db: Db, env: Bindings, chefId: string, bookingId: string) {
  const { booking } = await load(db, chefId, bookingId);
  if ((await repo.chefStatus(db, chefId))?.status !== 'live') {
    throw new AppError('FORBIDDEN', 403, 'Your profile is not live, so you can’t take new jobs');
  }
  const startCode = await jobOtpInsert(
    db,
    env.OTP_PEPPER,
    bookingId,
    'start',
    startWindow(booking),
  );
  await transition(db, bookingId, { type: 'chef_accepted', allergiesAck: true }, chef(chefId), {
    with: [startCode.query],
  });
  return getChefBooking(db, env, chefId, bookingId);
}

export async function declineBooking(
  db: Db,
  env: Bindings,
  chefId: string,
  bookingId: string,
  reason?: string,
  now = Date.now(),
) {
  await load(db, chefId, bookingId);
  const refund = await refundStatements(db, bookingId, 'chef_declined', now);
  await transition(db, bookingId, { type: 'chef_declined', reason }, chef(chefId), {
    now,
    with: refund.statements,
  });
  await sendRefund(env, db, refund.refundId);
  return getChefBooking(db, env, chefId, bookingId);
}

export async function onMyWay(
  db: Db,
  env: FieldKey,
  chefId: string,
  bookingId: string,
  etaMinutes: 15 | 30 | 45,
) {
  await load(db, chefId, bookingId);
  await transition(db, bookingId, { type: 'on_my_way', etaMinutes }, chef(chefId));
  return getChefBooking(db, env, chefId, bookingId);
}

export async function startJob(
  db: Db,
  env: Bindings,
  chefId: string,
  bookingId: string,
  input: { otp: string; lat: number; lng: number },
  now = Date.now(),
) {
  const { booking, address } = await load(db, chefId, bookingId);
  // Checked before the code so a wrong-state request doesn't burn a try.
  if (booking.state !== 'confirmed') {
    throw new AppError('INVALID_TRANSITION', 409, `Can't start a ${booking.state} booking`);
  }
  const markUsed = await checkJobOtp(
    db,
    env.OTP_PEPPER,
    bookingId,
    'start',
    input.otp,
    startWindow(booking),
    now,
  );
  const distanceM = Math.round(distanceKm(input.lat, input.lng, address.lat, address.lng) * 1000);
  if (distanceM > ARRIVAL_FLAG_METRES)
    log.warn('start code entered far from address', { bookingId, distanceM });
  await transition(db, bookingId, { type: 'job_started' }, chef(chefId), {
    now,
    with: [
      markUsed.query,
      db.insert(jobChecks).values({
        bookingId,
        kind: 'arrival',
        lat: input.lat,
        lng: input.lng,
        distanceM,
        at: now,
      }),
    ],
  });
  return getChefBooking(db, env, chefId, bookingId, now);
}

/** 30 min at the door, counted from the arrival time if the chef got there early. */
export const noShowFrom = (b: { date: string; slot: Slot }, atDoorAt: number | null) =>
  atDoorAt === null ? null : Math.max(arrivalAt(b), atDoorAt) + NO_SHOW_WAIT;

/** C14. Repeat taps keep the first time, which is what the wait counts from. */
export async function logAtDoor(
  db: Db,
  env: FieldKey,
  chefId: string,
  bookingId: string,
  at: { lat: number; lng: number },
  now = Date.now(),
) {
  const { booking, atDoorAt } = await load(db, chefId, bookingId);
  if (booking.state !== 'confirmed') {
    throw new AppError(
      'INVALID_TRANSITION',
      409,
      `Can't wait at the door of a ${booking.state} booking`,
    );
  }
  const { validFrom, validTo } = startWindow(booking);
  if (now < validFrom || now > validTo) {
    throw new AppError('INVALID_TRANSITION', 409, 'Not the time of this job');
  }
  if (atDoorAt === null) {
    await db
      .insert(jobChecks)
      .values({ bookingId, kind: 'door_wait', lat: at.lat, lng: at.lng, at: now });
  }
  return getChefBooking(db, env, chefId, bookingId, now);
}

/** C14. Refund and the chef's 50% fee follow from the outbox once payments exist. */
export async function markNoShow(
  db: Db,
  env: FieldKey,
  chefId: string,
  bookingId: string,
  now = Date.now(),
) {
  const { booking, atDoorAt } = await load(db, chefId, bookingId);
  const from = noShowFrom(booking, atDoorAt);
  if (booking.state === 'confirmed') {
    if (from === null) {
      throw new AppError('INVALID_TRANSITION', 409, 'Tap "I\'m at the door" first');
    }
    if (now < from)
      throw new AppError('INVALID_TRANSITION', 409, 'Wait 30 minutes at the door first');
  }
  await transition(db, bookingId, { type: 'no_show_marked' }, chef(chefId), { now });
  return getChefBooking(db, env, chefId, bookingId, now);
}

/** G16 seen from the chef: the guest's new time, if they asked for one. */
export async function answerReschedule(
  db: Db,
  env: FieldKey,
  chefId: string,
  bookingId: string,
  accept: boolean,
  now = Date.now(),
) {
  const { booking } = await load(db, chefId, bookingId);
  if (accept) await acceptReschedule(db, booking, chefId, now);
  else await declineReschedule(db, bookingId, now);
  return getChefBooking(db, env, chefId, bookingId, now);
}

export async function markDone(
  db: Db,
  env: Bindings,
  chefId: string,
  bookingId: string,
  now = Date.now(),
) {
  await load(db, chefId, bookingId);
  const finishCode = await jobOtpInsert(db, env.OTP_PEPPER, bookingId, 'finish', finishWindow(now));
  await transition(db, bookingId, { type: 'job_done' }, chef(chefId), {
    now,
    with: [finishCode.query],
  });
  await signalBooking(env, bookingId, JOB_DONE);
  return getChefBooking(db, env, chefId, bookingId, now);
}

export async function finishJob(
  db: Db,
  env: Bindings,
  chefId: string,
  bookingId: string,
  otp: string,
  now = Date.now(),
) {
  const { booking } = await load(db, chefId, bookingId);
  if (booking.state !== 'in_progress' || booking.subStatus !== 'awaiting_finish') {
    throw new AppError('INVALID_TRANSITION', 409, 'Tap done before the finish code');
  }
  const markUsed = await checkJobOtp(
    db,
    env.OTP_PEPPER,
    bookingId,
    'finish',
    otp,
    finishWindow(booking.doneAt ?? now),
    now,
  );
  await transition(db, bookingId, { type: 'job_finished' }, chef(chefId), {
    now,
    with: [markUsed.query],
  });
  return getChefBooking(db, env, chefId, bookingId, now);
}
