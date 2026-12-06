import {
  MAX_SIGNATURE_DISHES,
  MIN_SIGNATURE_DISHES,
  percentOf,
  type DishBody,
  type OnboardingStep,
  type SaveProfileBody,
} from '@senzo/schemas';
import { and, eq } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { FEES } from '../../config/fees';
import type { Db } from '../../db';
import { chefs, cookingDays, dishes, menuBands, setMenus } from '../../db/schema';
import type { Bindings } from '../../env';
import { AppError } from '../../lib/errors';
import { mediaStore } from '../../lib/media';
import { mediaPath, ownsKey } from '../uploads/service';
import * as repo from './repo';

const DEFAULT_MAX_GUESTS = 12;
/** Same minimum as the seeded signature menus. */
const SIGNATURE_MIN_BOOKING_PAISE = 400_000;

export function earnPerGuest(pricePaise: number) {
  const fee = percentOf(pricePaise, FEES.platformFeeBps);
  return pricePaise - fee - percentOf(fee, FEES.platformFeeGstBps);
}

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'chef';

async function requireOwnChef(db: Db, userId: string) {
  const chef = await repo.chefForUser(db, userId);
  if (!chef) throw new AppError('FORBIDDEN', 403, 'Save your profile first');
  return chef;
}

export async function getOnboarding(db: Db, userId: string) {
  const chef = await repo.chefForUser(db, userId);
  if (!chef) {
    return {
      chef: null,
      dishes: [],
      pricePerGuestPaise: null,
      earnPerGuestPaise: null,
      cookingDays: [],
      missing: ['profile', 'dishes', 'price', 'days'] as OnboardingStep[],
    };
  }
  const state = await repo.onboardingState(db, chef.id);
  const missing: OnboardingStep[] = [];
  if (!chef.figure) missing.push('profile');
  if (state.dishes.length < MIN_SIGNATURE_DISHES) missing.push('dishes');
  if (state.pricePerGuestPaise === null) missing.push('price');
  if (state.cookingDays.length === 0) missing.push('days');
  const { id, displayName, figure, status } = chef;
  return {
    chef: { id, displayName, figure, status },
    ...state,
    dishes: state.dishes.map(toDish),
    earnPerGuestPaise:
      state.pricePerGuestPaise === null ? null : earnPerGuest(state.pricePerGuestPaise),
    missing,
  };
}

/** Creates the draft chef on first save. */
export async function saveProfile(db: Db, userId: string, body: SaveProfileBody) {
  const chef = await repo.chefForUser(db, userId);
  if (chef) {
    await db
      .update(chefs)
      .set({ displayName: body.displayName, figure: body.figure })
      .where(eq(chefs.id, chef.id));
  } else {
    const base = slugify(body.displayName);
    const taken = await repo.slugsLike(db, base);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    await db.insert(chefs).values({
      userId,
      slug,
      displayName: body.displayName,
      figure: body.figure,
      status: 'draft',
    });
  }
  return getOnboarding(db, userId);
}

type DishEnv = Pick<Bindings, 'ENVIRONMENT' | 'MEDIA' | 'MEDIA_KV'>;
type DishRow = NonNullable<Awaited<ReturnType<typeof repo.ownDish>>>;

const toDish = ({ photoKey, ...d }: DishRow) => ({ ...d, photoUrl: mediaPath(photoKey) });

/** Ops reviews new and edited dishes; the dev API has no reviewer yet. */
const reviewStatusFor = (env: DishEnv) =>
  env.ENVIRONMENT === 'development' ? ('approved' as const) : ('pending' as const);

async function checkPhoto(env: DishEnv, userId: string, key: string) {
  if (!ownsKey(key, 'dish', userId) || !(await mediaStore(env).exists(key))) {
    throw new AppError('VALIDATION_FAILED', 400, 'Upload the photo first', {
      photoKey: ['Unknown photo'],
    });
  }
}

export async function addDish(db: Db, env: DishEnv, userId: string, body: DishBody) {
  const chef = await requireOwnChef(db, userId);
  if ((await repo.signatureCount(db, chef.id)) >= MAX_SIGNATURE_DISHES) {
    throw new AppError('LIMIT_REACHED', 409, `Up to ${MAX_SIGNATURE_DISHES} signature dishes`);
  }
  if (body.photoKey) await checkPhoto(env, userId, body.photoKey);
  const [row] = await db
    .insert(dishes)
    .values({
      chefId: chef.id,
      name: body.name,
      course: body.course,
      foodType: body.foodType,
      description: body.description || null,
      photoKey: body.photoKey ?? null,
      isSignature: true,
      reviewStatus: reviewStatusFor(env),
    })
    .returning(repo.dishColumns);
  return toDish(row!);
}

/** `photoKey` left out keeps the photo; null removes it. A replaced photo is deleted from R2. */
export async function updateDish(
  db: Db,
  env: DishEnv,
  userId: string,
  dishId: string,
  body: DishBody,
) {
  const chef = await requireOwnChef(db, userId);
  const current = await repo.ownDish(db, chef.id, dishId);
  if (!current) throw new AppError('NOT_FOUND', 404, 'Dish not found');
  const photoChanged = body.photoKey !== undefined && body.photoKey !== current.photoKey;
  if (photoChanged && body.photoKey) await checkPhoto(env, userId, body.photoKey);
  const [row] = await db
    .update(dishes)
    .set({
      name: body.name,
      course: body.course,
      foodType: body.foodType,
      description: body.description || null,
      ...(photoChanged ? { photoKey: body.photoKey } : {}),
      reviewStatus: reviewStatusFor(env),
    })
    .where(eq(dishes.id, dishId))
    .returning(repo.dishColumns);
  if (photoChanged && current.photoKey) await mediaStore(env).delete(current.photoKey);
  return toDish(row!);
}

export async function deleteDish(db: Db, env: DishEnv, userId: string, dishId: string) {
  const chef = await requireOwnChef(db, userId);
  const current = await repo.ownDish(db, chef.id, dishId);
  if (!current) throw new AppError('NOT_FOUND', 404, 'Dish not found');
  if ((await repo.dishInUse(db, dishId)) > 0) {
    throw new AppError('STATE_CONFLICT', 409, 'This dish is on a set menu; remove it there first');
  }
  await db.delete(dishes).where(eq(dishes.id, dishId));
  if (current.photoKey) await mediaStore(env).delete(current.photoKey);
}

/** One signature menu with one band, like the seeded rail chefs; search and quotes read it as is. */
export async function savePrice(db: Db, userId: string, pricePerGuestPaise: number) {
  const chef = await requireOwnChef(db, userId);
  const band = {
    minGuests: 2,
    maxGuests: chef.maxGuests ?? DEFAULT_MAX_GUESTS,
    pricePerGuestPaise,
  };
  const menuId = await repo.signatureMenuId(db, chef.id);
  if (menuId) {
    await db.batch([
      db.delete(menuBands).where(eq(menuBands.menuId, menuId)),
      db.insert(menuBands).values({ menuId, ...band }),
    ]);
  } else {
    const id = ulid();
    await db.batch([
      db.insert(setMenus).values({
        id,
        chefId: chef.id,
        name: repo.SIGNATURE_MENU,
        minBookingPaise: SIGNATURE_MIN_BOOKING_PAISE,
        isLive: true,
      }),
      db.insert(menuBands).values({ menuId: id, ...band }),
    ]);
  }
  return { pricePerGuestPaise, earnPerGuestPaise: earnPerGuest(pricePerGuestPaise) };
}

export async function saveCookingDays(db: Db, userId: string, weekdays: number[]) {
  const chef = await requireOwnChef(db, userId);
  const unique = [...new Set(weekdays)].sort();
  await db.batch([
    db.delete(cookingDays).where(eq(cookingDays.chefId, chef.id)),
    ...unique.map((weekday) =>
      db.insert(cookingDays).values({
        chefId: chef.id,
        weekday,
        slots: ['lunch' as const, 'dinner' as const],
      }),
    ),
  ]);
  return { weekdays: unique };
}

/** Q1 is open and C02 isn't built, so ops reviews every new chef; dev skips the review. */
export async function goLive(db: Db, env: Pick<Bindings, 'ENVIRONMENT'>, userId: string) {
  const chef = await requireOwnChef(db, userId);
  if (chef.status !== 'draft') {
    throw new AppError('STATE_CONFLICT', 409, `Already ${chef.status.replace('_', ' ')}`);
  }
  const { missing } = await getOnboarding(db, userId);
  if (missing.length > 0) {
    throw new AppError('ONBOARDING_INCOMPLETE', 422, `Still to do: ${missing.join(', ')}`, {
      missing,
    });
  }
  const status = env.ENVIRONMENT === 'development' ? 'live' : 'in_review';
  await db
    .update(chefs)
    .set({ status })
    .where(and(eq(chefs.id, chef.id), eq(chefs.status, 'draft')));
  return getOnboarding(db, userId);
}
