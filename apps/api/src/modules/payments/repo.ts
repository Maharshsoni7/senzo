import { and, count, eq } from 'drizzle-orm';
import type { Db } from '../../db';
import { addresses, bookings, payments, promoRedemptions } from '../../db/schema';

export const guestAddress = (db: Db, userId: string, addressId: string) =>
  db
    .select({ id: addresses.id })
    .from(addresses)
    .where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)))
    .get();

export async function promoUsedBy(db: Db, userId: string, code: string) {
  const [row] = await db
    .select({ n: count() })
    .from(promoRedemptions)
    .where(and(eq(promoRedemptions.userId, userId), eq(promoRedemptions.code, code)));
  return (row?.n ?? 0) > 0;
}

export async function paymentWithBooking(
  db: Db,
  where: { orderId: string } | { bookingId: string },
) {
  const row = await db
    .select({ payment: payments, booking: bookings })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(
      'orderId' in where
        ? eq(payments.razorpayOrderId, where.orderId)
        : eq(payments.bookingId, where.bookingId),
    )
    .get();
  return row ?? null;
}
