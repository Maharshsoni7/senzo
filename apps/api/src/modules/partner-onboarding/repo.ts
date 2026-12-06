import { and, count, eq, like, or } from 'drizzle-orm';
import type { Db } from '../../db';
import { chefs, cookingDays, dishes, menuBands, menuOptions, setMenus } from '../../db/schema';

/** The menu C03's price lives in. */
export const SIGNATURE_MENU = 'Signature';

export const chefForUser = (db: Db, userId: string) =>
  db
    .select({
      id: chefs.id,
      displayName: chefs.displayName,
      figure: chefs.figure,
      status: chefs.status,
      maxGuests: chefs.maxGuests,
    })
    .from(chefs)
    .where(eq(chefs.userId, userId))
    .get();

export async function slugsLike(db: Db, base: string) {
  const rows = await db
    .select({ slug: chefs.slug })
    .from(chefs)
    .where(or(eq(chefs.slug, base), like(chefs.slug, `${base}-%`)));
  return new Set(rows.map((r) => r.slug));
}

const dishColumns = {
  id: dishes.id,
  name: dishes.name,
  course: dishes.course,
  foodType: dishes.foodType,
  description: dishes.description,
  reviewStatus: dishes.reviewStatus,
  photoKey: dishes.photoKey,
};

const signatureOf = (chefId: string) =>
  and(eq(dishes.chefId, chefId), eq(dishes.isSignature, true));

export async function onboardingState(db: Db, chefId: string) {
  const [dishRows, price, days] = await db.batch([
    db.select(dishColumns).from(dishes).where(signatureOf(chefId)).orderBy(dishes.createdAt),
    db
      .select({ pricePerGuestPaise: menuBands.pricePerGuestPaise })
      .from(menuBands)
      .innerJoin(setMenus, eq(setMenus.id, menuBands.menuId))
      .where(and(eq(setMenus.chefId, chefId), eq(setMenus.name, SIGNATURE_MENU)))
      .limit(1),
    db
      .select({ weekday: cookingDays.weekday })
      .from(cookingDays)
      .where(eq(cookingDays.chefId, chefId))
      .orderBy(cookingDays.weekday),
  ]);
  return {
    dishes: dishRows,
    pricePerGuestPaise: price[0]?.pricePerGuestPaise ?? null,
    cookingDays: days.map((d) => d.weekday),
  };
}

export const signatureCount = async (db: Db, chefId: string) =>
  (await db.select({ n: count() }).from(dishes).where(signatureOf(chefId)).get())?.n ?? 0;

export const ownDish = (db: Db, chefId: string, dishId: string) =>
  db
    .select(dishColumns)
    .from(dishes)
    .where(and(eq(dishes.id, dishId), signatureOf(chefId)))
    .get();

export const dishInUse = async (db: Db, dishId: string) =>
  (await db.select({ n: count() }).from(menuOptions).where(eq(menuOptions.dishId, dishId)).get())
    ?.n ?? 0;

export const signatureMenuId = async (db: Db, chefId: string) =>
  (
    await db
      .select({ id: setMenus.id })
      .from(setMenus)
      .where(and(eq(setMenus.chefId, chefId), eq(setMenus.name, SIGNATURE_MENU)))
      .get()
  )?.id ?? null;

export { dishColumns };
