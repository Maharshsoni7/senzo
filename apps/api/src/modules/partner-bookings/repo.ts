import { and, eq, gt, inArray, max, min, notInArray, sum } from 'drizzle-orm';
import type { Db } from '../../db';
import {
  addresses,
  bookingEvents,
  bookingItems,
  bookings,
  chefs,
  foodProfiles,
  jobChecks,
  kitchenChecks,
  rescheduleRequests,
  reviews,
  setMenus,
  tips,
  users,
} from '../../db/schema';

const columns = {
  booking: bookings,
  menuName: setMenus.name,
  guestName: users.name,
  area: addresses.area,
  requestedAt: bookingEvents.at,
};

const base = (db: Db) =>
  db
    .select(columns)
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.guestId))
    .innerJoin(addresses, eq(addresses.id, bookings.addressId))
    .leftJoin(setMenus, eq(setMenus.id, bookings.menuId))
    .leftJoin(
      bookingEvents,
      and(eq(bookingEvents.bookingId, bookings.id), eq(bookingEvents.toState, 'requested')),
    );

const visible = notInArray(bookings.state, ['payment_pending', 'expired']);

export const chefStatus = (db: Db, chefId: string) =>
  db.select({ status: chefs.status }).from(chefs).where(eq(chefs.id, chefId)).get();

/** A chef has tens of bookings at beta scale, so the list is sorted and paged in memory. */
export const chefBookings = (db: Db, chefId: string) =>
  base(db).where(and(eq(bookings.chefId, chefId), visible));

export async function chefBooking(db: Db, chefId: string, bookingId: string) {
  const rows = await base(db).where(
    and(eq(bookings.id, bookingId), eq(bookings.chefId, chefId), visible),
  );
  const row = rows[0];
  if (!row) return null;

  const [address, items, profile, kitchen, door] = await db.batch([
    db
      .select({
        area: addresses.area,
        city: addresses.city,
        line1: addresses.line1,
        pincode: addresses.pincode,
        lat: addresses.lat,
        lng: addresses.lng,
        flatEnc: addresses.flatEnc,
        gateNotesEnc: addresses.gateNotesEnc,
      })
      .from(addresses)
      .where(eq(addresses.id, row.booking.addressId)),
    db
      .select({ course: bookingItems.course, dishName: bookingItems.dishName })
      .from(bookingItems)
      .where(eq(bookingItems.bookingId, bookingId)),
    db
      .select({
        allergies: foodProfiles.allergies,
        rules: foodProfiles.rules,
        notes: foodProfiles.notes,
      })
      .from(foodProfiles)
      .where(eq(foodProfiles.userId, row.booking.guestId)),
    db
      .select({
        gas: kitchenChecks.gas,
        oven: kitchenChecks.oven,
        mixer: kitchenChecks.mixer,
        fridge: kitchenChecks.fridge,
      })
      .from(kitchenChecks)
      .where(eq(kitchenChecks.bookingId, bookingId)),
    db
      .select({ at: min(jobChecks.at) })
      .from(jobChecks)
      .where(and(eq(jobChecks.bookingId, bookingId), eq(jobChecks.kind, 'door_wait'))),
  ]);
  return {
    ...row,
    address: address[0]!,
    items,
    profile: profile[0] ?? null,
    kitchen: kitchen[0] ?? null,
    atDoorAt: door[0]?.at ?? null,
  };
}

/** Guest rating, tips and cancel time for a page of bookings, in one batch. */
export async function bookingExtras(db: Db, bookingIds: string[], now = Date.now()) {
  if (bookingIds.length === 0) {
    return {
      stars: new Map<string, number>(),
      tips: new Map<string, number>(),
      cancelledAt: new Map<string, number | null>(),
      rescheduleAsked: new Set<string>(),
    };
  }
  const [stars, tipRows, cancels, asked] = await db.batch([
    db
      .select({ bookingId: reviews.bookingId, stars: reviews.stars })
      .from(reviews)
      .where(and(inArray(reviews.bookingId, bookingIds), eq(reviews.authorSide, 'guest'))),
    db
      .select({ bookingId: tips.bookingId, amountPaise: sum(tips.amountPaise).mapWith(Number) })
      .from(tips)
      .where(inArray(tips.bookingId, bookingIds))
      .groupBy(tips.bookingId),
    db
      .select({ bookingId: bookingEvents.bookingId, at: max(bookingEvents.at) })
      .from(bookingEvents)
      .where(
        and(inArray(bookingEvents.bookingId, bookingIds), eq(bookingEvents.toState, 'cancelled')),
      )
      .groupBy(bookingEvents.bookingId),
    db
      .select({ bookingId: rescheduleRequests.bookingId })
      .from(rescheduleRequests)
      .where(
        and(
          inArray(rescheduleRequests.bookingId, bookingIds),
          eq(rescheduleRequests.status, 'pending'),
          gt(rescheduleRequests.expiresAt, now),
        ),
      ),
  ]);
  return {
    stars: new Map(stars.map((r) => [r.bookingId, r.stars])),
    tips: new Map(tipRows.map((r) => [r.bookingId, r.amountPaise])),
    cancelledAt: new Map(cancels.map((r) => [r.bookingId, r.at])),
    rescheduleAsked: new Set(asked.map((r) => r.bookingId)),
  };
}
