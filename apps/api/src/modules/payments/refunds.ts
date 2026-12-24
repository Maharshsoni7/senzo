import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { ulid } from 'ulidx';
import type { Db } from '../../db';
import { bookings, payments, refunds, walletEntries } from '../../db/schema';
import type { Bindings } from '../../env';
import { log } from '../../lib/log';
import { razorpay } from '../../vendors/razorpay';
import { cancellationOutcome, type CancelReason } from '../bookings/policy';
import { cancellationLines } from '../ledger/entries';
import { ledgerTxn } from '../ledger/service';

type Statement = BatchItem<'sqlite'>;

const SWEEP_LIMIT = 20;

const capturedPayment = (db: Db, bookingId: string) =>
  db
    .select()
    .from(payments)
    .where(and(eq(payments.bookingId, bookingId), eq(payments.status, 'captured')))
    .get();

/**
 * Ledger, refund and wallet rows for cancelling a paid booking, to commit in the same batch as
 * the transition. Unpaid bookings (seeded ones) get nothing.
 */
export async function refundStatements(
  db: Db,
  bookingId: string,
  reason: CancelReason,
  now: number,
): Promise<{ statements: Statement[]; refundId: string | null }> {
  const payment = await capturedPayment(db, bookingId);
  if (!payment) return { statements: [], refundId: null };
  const booking = await db.select().from(bookings).where(eq(bookings.id, bookingId)).get();
  if (!booking) return { statements: [], refundId: null };

  const outcome = cancellationOutcome(booking, reason, now);
  const ledger = await ledgerTxn(db, {
    lines: cancellationLines(booking, outcome),
    bookingId: booking.id,
    memo: `cancelled: ${reason}`,
    at: now,
  });
  const statements: Statement[] = [...ledger.statements];

  const refundId = outcome.refund.toCardPaise > 0 ? ulid() : null;
  if (refundId) {
    statements.push(
      db.insert(refunds).values({
        id: refundId,
        bookingId: booking.id,
        amountPaise: outcome.refund.toCardPaise,
        reason,
      }),
    );
  }
  const wallet = [
    { amountPaise: outcome.refund.toWalletPaise, reason: 'refund_credit' as const },
    { amountPaise: outcome.creditPaise, reason: 'goodwill' as const },
  ].filter((w) => w.amountPaise > 0);
  for (const w of wallet) {
    statements.push(
      db.insert(walletEntries).values({ userId: booking.guestId, bookingId: booking.id, ...w }),
    );
  }
  if (outcome.refund.totalPaise === booking.totalPaise) {
    statements.push(
      db
        .update(payments)
        .set({ status: 'refunded', updatedAt: now })
        .where(eq(payments.id, payment.id)),
    );
  }
  return { statements, refundId };
}

/** Never throws: the cancellation is committed and the cron retries rows Razorpay hasn't taken. */
export async function sendRefund(env: Bindings, db: Db, refundId: string | null) {
  if (!refundId) return;
  try {
    const row = await db
      .select({ refund: refunds, paymentId: payments.razorpayPaymentId })
      .from(refunds)
      .innerJoin(payments, eq(payments.bookingId, refunds.bookingId))
      .where(and(eq(refunds.id, refundId), inArray(payments.status, ['captured', 'refunded'])))
      .get();
    if (!row || row.refund.razorpayRefundId || !row.paymentId) return;

    const sent = await razorpay(env).createRefund(
      row.paymentId,
      row.refund.amountPaise,
      row.refund.reason,
      row.refund.id,
    );
    await db
      .update(refunds)
      .set({ razorpayRefundId: sent.id, updatedAt: Date.now() })
      .where(eq(refunds.id, refundId));
  } catch (err) {
    log.error('refund not sent', { refundId, err });
  }
}

export async function sendPendingRefunds(env: Bindings, db: Db) {
  const waiting = await db
    .select({ id: refunds.id })
    .from(refunds)
    .where(and(isNull(refunds.razorpayRefundId), eq(refunds.status, 'pending')))
    .limit(SWEEP_LIMIT);
  for (const r of waiting) await sendRefund(env, db, r.id);
  return waiting.length;
}
