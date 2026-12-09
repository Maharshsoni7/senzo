import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db';
import { dishes, menuAddons, menuBands, menuCourses, menuOptions, setMenus } from '../../db/schema';

export const eventMenus = (db: Db, chefId: string) =>
  db
    .select()
    .from(setMenus)
    .where(and(eq(setMenus.chefId, chefId), eq(setMenus.kind, 'event')))
    .orderBy(asc(setMenus.sort), asc(setMenus.createdAt));

export async function menuParts(db: Db, menuIds: string[]) {
  if (menuIds.length === 0) return { bands: [], courses: [], options: [], addons: [] };
  const [bands, courses, options, addons] = await db.batch([
    db
      .select()
      .from(menuBands)
      .where(inArray(menuBands.menuId, menuIds))
      .orderBy(asc(menuBands.minGuests)),
    db
      .select()
      .from(menuCourses)
      .where(inArray(menuCourses.menuId, menuIds))
      .orderBy(asc(menuCourses.position)),
    db
      .select({ option: menuOptions, menuId: menuCourses.menuId, dishName: dishes.name })
      .from(menuOptions)
      .innerJoin(menuCourses, eq(menuCourses.id, menuOptions.courseId))
      .innerJoin(dishes, eq(dishes.id, menuOptions.dishId))
      .where(inArray(menuCourses.menuId, menuIds))
      .orderBy(asc(menuOptions.position)),
    db.select().from(menuAddons).where(inArray(menuAddons.menuId, menuIds)),
  ]);
  return { bands, courses, options, addons };
}

export const ownDishIds = async (db: Db, chefId: string, ids: string[]) =>
  ids.length === 0
    ? new Set<string>()
    : new Set(
        (
          await db
            .select({ id: dishes.id })
            .from(dishes)
            .where(and(eq(dishes.chefId, chefId), inArray(dishes.id, ids)))
        ).map((d) => d.id),
      );
