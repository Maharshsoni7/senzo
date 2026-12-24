import { percentOf, type CreateBookingBody, type VerifyPaymentBody } from '@senzo/schemas';
import { and, eq, sql } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { FEES } from '../../config/fees';
import { CHECKOUT_LOCK_MS } from '../../config/policy';
import type { Db } from '../../db';
import {
  bookingEvents,
  bookingItems,
  bookings,
  payments,
  promoRedemptions,
  refunds,
  webhookEvents,
} from '../../db/schema';
import { slotLock } from '../../lib/slot-lock';
import type { Bindings } from '../../env';
import { hmacSha256Hex } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { log } from '../../lib/log';
import { FAKE_KEYS, razorpay } from '../../vendors/razorpay';
import { assertSlotOpen } from '../availability/service';
import { PAYMENT_CAPTURED, signalBooking, startBookingTimers } from '../bookings/signals';
import { transition } from '../bookings/transition';
import { captureLines, gatewayFeeLines } from '../ledger/entries';
import { ledgerTxn } from '../ledger/service';
import { sendRefund } from './refunds';
import { priceQuote } from '../quotes/engine';
import { findActivePromo, loadMenuForQuote } from '../quotes/repo';
import * as repo from './repo';

type PaymentRow = typeof payments.$inferSelect;
type BookingRow = typeof bookings.$inferSelect;

export async function createBooking(
  env: Bindings,
  db: Db,
  userId: string,
  body: CreateBookingBody,
  now = Date.now(),
) {
  const menu = await loadMenuForQuote(db, body.menuId);
  const address = await repo.guestAddress(db, userId, body.addressId);
  if (!menu) throw new AppError('NOT_FOUND', 404, 'Menu not found');
  if (!address) throw new AppError('NOT_FOUND', 404, 'Address not found');

  const promo = body.promo ? await findActivePromo(db, body.promo, now) : null;
  if (body.promo && (!promo || (await repo.promoUsedBy(db, userId, body.promo)))) {
    throw new AppError('PROMO_INVALID', 422, 'Promo code is not valid');
  }

  const q = priceQuote(menu, {
    guests: body.guests,
    foodRule: body.foodRule,
    optionIds: body.options,
    addonIds: body.addons,
    groceriesBy: body.groceriesBy,
    kitchen: body.kitchen,
    promo,
  });
  if (!q.bookable) {
    throw new AppError('BELOW_CHEF_MINIMUM', 422, 'Below the chef’s minimum booking');
  }
  await assertSlotOpen(db, menu.chefId, body.date, body.slot, now);

  const bookingId = ulid();
  const lock = slotLock(env, menu.chefId, body.date, body.slot);
  const hold = await lock.acquire(bookingId, CHECKOUT_LOCK_MS);
  if (!hold.ok) {
    throw new AppError(
      'SLOT_LOCKED',
      409,
      'Someone is booking this slot right now; try again soon',
    );
  }

  try {
    const rp = razorpay(env);
    const order = await rp.createOrder(q.totalPaise, bookingId);
    const [[created]] = await db.batch([
      db
        .insert(bookings)
        .values({
          id: bookingId,
          // Next SZ- number in the same statement; the unique index catches a race.
          code: sql`(SELECT 'SZ-' || (COALESCE(MAX(CAST(SUBSTR(code, 4) AS INTEGER)), 1000) + 1) FROM bookings)`,
          guestId: userId,
          chefId: menu.chefId,
          menuId: menu.id,
          addressId: address.id,
          date: body.date,
          slot: body.slot,
          guests: q.guests,
          foodRule: q.foodRule,
          groceriesBy: q.groceriesBy,
          state: 'payment_pending',
          priceSnapshot: q,
          menuTotalPaise: q.menuTotalPaise,
          convenienceFeePaise: q.convenienceFeePaise,
          feeGstPaise: q.convenienceFeeGstPaise,
          processingFeePaise: q.processingFeePaise,
          promoCode: q.promo?.code ?? null,
          promoPaise: q.promo?.discountPaise ?? 0,
          totalPaise: q.totalPaise,
          platformFeePaise: q.chef.platformFeePaise,
          platformFeeGstPaise: q.chef.platformFeeGstPaise,
          chefSharePaise: q.chef.earningsPaise,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ code: bookings.code }),
      db.insert(bookingItems).values([
        ...q.items.map((i) => ({
          bookingId,
          course: i.course,
          dishName: i.servedAs ?? i.dishName,
          extraPaise: i.extraPaise,
        })),
        ...q.addons.map((a) => ({
          bookingId,
          dishName: a.name,
          extraPaise: a.pricePerGuestPaise,
          isAddon: true,
        })),
      ]),
      db.insert(payments).values({
        bookingId,
        razorpayOrderId: order.id,
        amountPaise: q.totalPaise,
      }),
      db.insert(bookingEvents).values({
        bookingId,
        toState: 'payment_pending',
        actor: 'guest',
        actorId: userId,
        at: now,
      }),
      ...(q.promo
        ? [db.insert(promoRedemptions).values({ code: q.promo.code, userId, bookingId })]
        : []),
    ]);

    await startBookingTimers(env, {
      bookingId,
      chefId: menu.chefId,
      date: body.date,
      slot: body.slot,
    }).catch((err: unknown) => log.error('booking timers not started', { bookingId, err }));

    return {
      bookingId,
      code: created!.code,
      razorpayOrderId: order.id,
      amountPaise: q.totalPaise,
      keyId: rp.keyId,
      fake: rp.fake,
      expiresAt: hold.expiresAt,
    };
  } catch (err) {
    await lock.release(bookingId);
    throw err;
  }
}

/** The SDK's success callback; paid still waits for the captured webhook. */
export async function verifyPayment(
  env: Bindings,
  db: Db,
  userId: string,
  bookingId: string,
  body: VerifyPaymentBody,
  now = Date.now(),
) {
  const row = await repo.paymentWithBooking(db, { orderId: body.razorpayOrderId });
  if (!row || row.booking.id !== bookingId || row.booking.guestId !== userId) {
    throw new AppError('NOT_FOUND', 404, 'Booking not found');
  }
  const ok = await razorpay(env).verifyPaymentSignature(
    body.razorpayOrderId,
    body.razorpayPaymentId,
    body.razorpaySignature,
  );
  if (!ok) throw new AppError('PAYMENT_SIGNATURE_INVALID', 400, 'Payment could not be verified');

  if (row.payment.signatureVerifiedAt === null) {
    await db
      .update(payments)
      .set({
        signatureVerifiedAt: now,
        razorpayPaymentId: row.payment.razorpayPaymentId ?? body.razorpayPaymentId,
        updatedAt: now,
      })
      .where(eq(payments.id, row.payment.id));
  }
  return markPaidIfReady(env, db, row.payment.id, now);
}

export async function paymentStatus(db: Db, userId: string, bookingId: string) {
  const row = await repo.paymentWithBooking(db, { bookingId });
  if (!row || row.booking.guestId !== userId) {
    throw new AppError('NOT_FOUND', 404, 'Booking not found');
  }
  return statusView(row.booking);
}

const statusView = (b: Pick<BookingRow, 'id' | 'state'>) => ({
  bookingId: b.id,
  state: b.state,
  paid: b.state !== 'payment_pending' && b.state !== 'expired',
});

/** Moves the booking to `requested` once both the signature and the capture are in. */
async function markPaidIfReady(env: Bindings, db: Db, paymentId: string, now: number) {
  const row = await db
    .select({ payment: payments, booking: bookings })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(eq(payments.id, paymentId))
    .get();
  if (!row) throw new AppError('NOT_FOUND', 404, 'Payment not found');
  const { payment, booking } = row;

  const ready =
    booking.state === 'payment_pending' &&
    payment.status === 'captured' &&
    payment.signatureVerifiedAt !== null;
  if (!ready) return statusView(booking);

  const ledger = await ledgerTxn(db, {
    lines: [...captureLines(booking), ...gatewayFeeLines(payment.gatewayFeePaise ?? 0)],
    bookingId: booking.id,
    memo: 'payment captured',
    at: now,
  });
  try {
    await transition(
      db,
      booking.id,
      { type: 'payment_captured' },
      { kind: 'system' },
      { now, with: ledger.statements },
    );
  } catch (err) {
    // The other half (verify or webhook) won the race and already moved it.
    const raced =
      err instanceof AppError &&
      (err.code === 'STATE_CONFLICT' || err.code === 'INVALID_TRANSITION');
    if (!raced) throw err;
  }
  await signalBooking(env, booking.id, PAYMENT_CAPTURED);
  await slotLock(env, booking.chefId, booking.date, booking.slot).release(booking.id);
  return statusView({ id: booking.id, state: 'requested' });
}

type RazorpayPaymentEntity = {
  id: string;
  order_id: string;
  amount: number;
  method?: string;
  fee?: number;
  status: string;
};
type RazorpayWebhook = {
  event: string;
  payload: {
    payment?: { entity: RazorpayPaymentEntity };
    refund?: { entity: { id: string; payment_id: string; amount: number } };
  };
};

/** Verified, stored once per event id, then handled inline (no Queue yet, see docs/api.md). */
export async function handleRazorpayWebhook(
  env: Bindings,
  db: Db,
  rawBody: string,
  signature: string,
  eventIdHeader: string | undefined,
  now = Date.now(),
) {
  if (!signature || !(await razorpay(env).verifyWebhookSignature(rawBody, signature))) {
    throw new AppError('UNAUTHORIZED', 401, 'Bad webhook signature');
  }
  const event = JSON.parse(rawBody) as RazorpayWebhook;
  const entity = event.payload.payment?.entity;
  const eventId = eventIdHeader ?? `${event.event}:${entity?.id ?? ulid()}`;

  // Payloads carry the payer's phone and email, so only what we act on is kept.
  const stored = {
    event: event.event,
    paymentId: entity?.id,
    orderId: entity?.order_id,
    amount: entity?.amount,
    method: entity?.method,
    fee: entity?.fee,
    status: entity?.status,
    refundId: event.payload.refund?.entity.id,
  };
  await db
    .insert(webhookEvents)
    .values({ provider: 'razorpay', eventId, signatureOk: true, payload: JSON.stringify(stored) })
    .onConflictDoNothing();
  const saved = await db
    .select()
    .from(webhookEvents)
    .where(and(eq(webhookEvents.provider, 'razorpay'), eq(webhookEvents.eventId, eventId)))
    .get();
  if (saved?.processedAt) return { duplicate: true };

  if (event.event === 'payment.captured' && entity) await onCaptured(env, db, entity, now);
  else if (event.event === 'payment.failed' && entity) await onFailed(db, entity, now);
  else if (
    (event.event === 'refund.processed' || event.event === 'refund.failed') &&
    event.payload.refund
  ) {
    const status = event.event === 'refund.processed' ? 'processed' : 'failed';
    const refundId = event.payload.refund.entity.id;
    if (status === 'failed') log.error('refund failed at Razorpay', { refundId });
    await db
      .update(refunds)
      .set({ status, updatedAt: now })
      .where(eq(refunds.razorpayRefundId, refundId));
  }

  await db.update(webhookEvents).set({ processedAt: now }).where(eq(webhookEvents.id, saved!.id));
  return { duplicate: false };
}

async function onCaptured(env: Bindings, db: Db, entity: RazorpayPaymentEntity, now: number) {
  const row = await repo.paymentWithBooking(db, { orderId: entity.order_id });
  if (!row) {
    log.warn('captured payment for an unknown order', { orderId: entity.order_id });
    return;
  }
  const { payment, booking } = row;
  if (entity.amount !== payment.amountPaise) {
    log.error('captured amount differs from the order', {
      bookingId: booking.id,
      expected: payment.amountPaise,
      got: entity.amount,
    });
    return;
  }

  if (payment.status !== 'captured' && payment.status !== 'refunded') {
    await db
      .update(payments)
      .set({
        status: 'captured',
        razorpayPaymentId: entity.id,
        method: entity.method ?? null,
        capturedAt: now,
        gatewayFeePaise: entity.fee ?? 0,
        updatedAt: now,
      })
      .where(eq(payments.id, payment.id));
  }

  if (booking.state === 'expired' && payment.status !== 'refunded') {
    await refundLateCapture(env, db, payment, entity, now);
    return;
  }
  await markPaidIfReady(env, db, payment.id, now);
}

async function onFailed(db: Db, entity: RazorpayPaymentEntity, now: number) {
  await db
    .update(payments)
    .set({ status: 'failed', updatedAt: now })
    .where(and(eq(payments.razorpayOrderId, entity.order_id), eq(payments.status, 'created')));
}

/** Money arrived after the checkout expired: give it all back; Razorpay keeps its fee. */
async function refundLateCapture(
  env: Bindings,
  db: Db,
  payment: PaymentRow,
  entity: RazorpayPaymentEntity,
  now: number,
) {
  const refundId = ulid();
  const fee = entity.fee ?? 0;
  const ledger = await ledgerTxn(db, {
    lines: [
      { kind: 'guest_cash', amountPaise: entity.amount },
      { kind: 'guest_cash', amountPaise: -entity.amount },
      ...gatewayFeeLines(fee),
    ],
    bookingId: payment.bookingId,
    memo: 'late capture refunded',
    at: now,
  });
  await db.batch([
    db.insert(refunds).values({
      id: refundId,
      bookingId: payment.bookingId,
      amountPaise: entity.amount,
      reason: 'checkout_expired',
    }),
    db
      .update(payments)
      .set({ status: 'refunded', updatedAt: now })
      .where(eq(payments.id, payment.id)),
    ...ledger.statements,
  ]);
  await sendRefund(env, db, refundId);
}

/** Dev API without keys: what the SDK and Razorpay would send for a successful payment. */
export async function fakePay(env: Bindings, db: Db, userId: string, orderId: string) {
  if (env.ENVIRONMENT !== 'development' || !razorpay(env).fake) {
    throw new AppError('NOT_FOUND', 404);
  }
  const row = await repo.paymentWithBooking(db, { orderId });
  if (!row || row.booking.guestId !== userId)
    throw new AppError('NOT_FOUND', 404, 'Order not found');

  const paymentId = `pay_fake_${ulid()}`;
  const body = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: orderId,
          amount: row.payment.amountPaise,
          method: 'upi',
          fee: percentOf(row.payment.amountPaise, FEES.gatewayRateBps),
          status: 'captured',
        },
      },
    },
  });
  await handleRazorpayWebhook(
    env,
    db,
    body,
    await hmacSha256Hex(FAKE_KEYS.webhookSecret, body),
    `evt_fake_${ulid()}`,
  );
  return {
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: await hmacSha256Hex(FAKE_KEYS.keySecret, `${orderId}|${paymentId}`),
  };
}
