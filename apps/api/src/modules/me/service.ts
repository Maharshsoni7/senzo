import type { AddAddressBody, FoodProfile } from '@senzo/schemas';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db';
import { addresses, foodProfiles, users } from '../../db/schema';
import type { Bindings } from '../../env';
import { decryptField, encryptField } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { inPolygon } from '../../lib/geo';
import { placesClient, type Place } from '../../vendors/places';
import * as repo from './repo';

type Env = Pick<Bindings, 'ENVIRONMENT' | 'GOOGLE_PLACES_KEY' | 'FIELD_ENC_KEY'>;

type FoodRow = Pick<typeof foodProfiles.$inferSelect, 'allergies' | 'rules' | 'notes'>;

const toFoodProfile = (row: FoodRow | null): FoodProfile => ({
  allergies: row?.allergies ?? [],
  jainCount: row?.rules.jainCount ?? 0,
  noOnionGarlic: row?.rules.noOnionGarlic ?? false,
  notes: row?.notes ?? null,
});

export async function getMe(db: Db, userId: string) {
  const p = await repo.profile(db, userId);
  if (!p.user) throw new AppError('UNAUTHORIZED', 401, 'Account not found');
  return {
    ...p.user,
    walletPaise: p.walletPaise,
    addressCount: p.addressCount,
    foodProfile: toFoodProfile(p.food),
  };
}

export async function updateMe(db: Db, userId: string, name: string) {
  await db.update(users).set({ name }).where(eq(users.id, userId));
  return getMe(db, userId);
}

export async function saveFoodProfile(db: Db, userId: string, body: FoodProfile) {
  const row = {
    allergies: [...new Set(body.allergies.map((a) => a.toLowerCase()))],
    rules: { jainCount: body.jainCount, noOnionGarlic: body.noOnionGarlic },
    notes: body.notes || null,
  };
  await db
    .insert(foodProfiles)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: foodProfiles.userId, set: row });
  return toFoodProfile(row);
}

async function areaFor(db: Db, lat: number, lng: number) {
  const area = (await repo.liveAreas(db)).find((a) =>
    inPolygon(lat, lng, a.polygon.coordinates[0]!),
  );
  return area ? { id: area.id, name: area.name } : null;
}

export async function withArea(db: Db, place: Place) {
  return { ...place, serviceArea: await areaFor(db, place.lat, place.lng) };
}

export const placeDetails = async (db: Db, env: Env, placeId: string, session: string) =>
  withArea(db, await placesClient(env).details(placeId, session));

export const placeReverse = async (db: Db, env: Env, lat: number, lng: number) =>
  withArea(db, await placesClient(env).reverse(lat, lng));

const open = async (key: string, sealed: string | null) =>
  sealed === null ? null : decryptField(key, sealed);

export async function listAddresses(db: Db, env: Env, userId: string) {
  const rows = await repo.userAddresses(db, userId);
  return {
    items: await Promise.all(
      rows.map(async ({ address: a, serviceArea }) => ({
        id: a.id,
        label: a.label,
        line1: a.line1,
        area: a.area,
        city: a.city,
        pincode: a.pincode,
        flat: await open(env.FIELD_ENC_KEY, a.flatEnc),
        gateNotes: await open(env.FIELD_ENC_KEY, a.gateNotesEnc),
        isDefault: a.isDefault,
        serviceArea,
      })),
    ),
  };
}

export async function addAddress(db: Db, env: Env, userId: string, body: AddAddressBody) {
  const places = placesClient(env);
  const place = body.placeId
    ? await places.details(body.placeId, body.session ?? body.placeId)
    : await places.reverse(body.lat!, body.lng!);
  const area = await areaFor(db, place.lat, place.lng);
  if (!area) {
    throw new AppError('OUTSIDE_SERVICE_AREA', 422, `We're not in ${place.city || place.area} yet`);
  }
  const flat = body.floor ? `${body.flat}, ${body.floor}` : body.flat;
  const isFirst = (await repo.userAddresses(db, userId)).length === 0;
  await db.insert(addresses).values({
    userId,
    label: body.label,
    line1: [body.building, body.landmark].filter(Boolean).join(', '),
    area: place.area,
    city: place.city,
    pincode: place.pincode,
    lat: place.lat,
    lng: place.lng,
    flatEnc: await encryptField(env.FIELD_ENC_KEY, flat),
    gateNotesEnc: body.gate ? await encryptField(env.FIELD_ENC_KEY, body.gate) : null,
    serviceAreaId: area.id,
    isDefault: isFirst,
  });
  return listAddresses(db, env, userId);
}

export async function deleteAddress(db: Db, userId: string, addressId: string) {
  const own = and(eq(addresses.id, addressId), eq(addresses.userId, userId));
  const row = await db.select({ id: addresses.id }).from(addresses).where(own).get();
  if (!row) throw new AppError('NOT_FOUND', 404, 'Address not found');
  if ((await repo.openBookingsAt(db, addressId)) > 0) {
    throw new AppError('STATE_CONFLICT', 409, 'A booking still uses this address');
  }
  await db.delete(addresses).where(own);
}
