import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db';
import { bookings, reviews } from '../../db/schema';

export const bookingFor = (db: Db, bookingId: string) =>
  db
    .select({
      id: bookings.id,
      guestId: bookings.guestId,
      chefId: bookings.chefId,
      state: bookings.state,
    })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .get();

export const reviewBy = (db: Db, bookingId: string, side: 'guest' | 'chef') =>
  db
    .select({ id: reviews.id, stars: reviews.stars })
    .from(reviews)
    .where(and(eq(reviews.bookingId, bookingId), eq(reviews.authorSide, side)))
    .get();
