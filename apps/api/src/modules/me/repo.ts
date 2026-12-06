import { and, count, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db';
import { addresses, bookings, foodProfiles, serviceAreas, users, wallets } from '../../db/schema';

export async function profile(db: Db, userId: string) {
  const [user, wallet, addressCount, food] = await db.batch([
    db
      .select({ id: users.id, name: users.name, phone: users.phoneE164 })
      .from(users)
      .where(eq(users.id, userId)),
    db.select({ balance: wallets.balancePaise }).from(wallets).where(eq(wallets.userId, userId)),
    db.select({ n: count() }).from(addresses).where(eq(addresses.userId, userId)),
    db.select().from(foodProfiles).where(eq(foodProfiles.userId, userId)),
  ]);
  return {
    user: user[0] ?? null,
    walletPaise: wallet[0]?.balance ?? 0,
    addressCount: addressCount[0]?.n ?? 0,
    food: food[0] ?? null,
  };
}

export const liveAreas = (db: Db) =>
  db
    .select({ id: serviceAreas.id, name: serviceAreas.name, polygon: serviceAreas.polygon })
    .from(serviceAreas)
    .where(eq(serviceAreas.isLive, true));

export const userAddresses = (db: Db, userId: string) =>
  db
    .select({ address: addresses, serviceArea: serviceAreas.name })
    .from(addresses)
    .leftJoin(serviceAreas, eq(serviceAreas.id, addresses.serviceAreaId))
    .where(eq(addresses.userId, userId))
    .orderBy(addresses.createdAt);

const OPEN_STATES = ['payment_pending', 'requested', 'confirmed', 'in_progress'] as const;

export const openBookingsAt = async (db: Db, addressId: string) =>
  (
    await db
      .select({ n: count() })
      .from(bookings)
      .where(and(eq(bookings.addressId, addressId), inArray(bookings.state, [...OPEN_STATES])))
      .get()
  )?.n ?? 0;
