import { percentOf, type MenuBody } from '@senzo/schemas';
import { and, eq, inArray } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { ulid } from 'ulidx';
import { FEES } from '../../config/fees';
import type { Db } from '../../db';
import { menuAddons, menuBands, menuCourses, menuOptions, setMenus } from '../../db/schema';
import { AppError } from '../../lib/errors';
import * as repo from './repo';

type Statement = BatchItem<'sqlite'>;
// D1 allows 100 bound parameters per statement; an option row binds up to 11.
const OPTION_ROWS_PER_INSERT = 8;

/** What the chef keeps per guest at a band price (same fee rule as the quote engine). */
export function earnPerGuest(pricePaise: number) {
  const fee = percentOf(pricePaise, FEES.platformFeeBps);
  return pricePaise - fee - percentOf(fee, FEES.platformFeeGstBps);
}

export async function listMenus(db: Db, chefId: string) {
  const menus = await repo.eventMenus(db, chefId);
  const parts = await repo.menuParts(
    db,
    menus.map((m) => m.id),
  );
  return {
    items: menus.map((m) => ({
      id: m.id,
      name: m.name,
      summary: m.summary,
      isLive: m.isLive,
      minBookingPaise: m.minBookingPaise,
      grocerySavingPaise: m.grocerySavingPaise,
      offersJain: m.offersJain,
      offersNog: m.offersNog,
      bands: parts.bands
        .filter((b) => b.menuId === m.id)
        .map((b) => ({
          minGuests: b.minGuests,
          maxGuests: b.maxGuests,
          pricePerGuestPaise: b.pricePerGuestPaise,
          earnPerGuestPaise: earnPerGuest(b.pricePerGuestPaise),
        })),
      courses: parts.courses
        .filter((c) => c.menuId === m.id)
        .map((c) => ({
          id: c.id,
          name: c.name,
          options: parts.options
            .filter((o) => o.option.courseId === c.id)
            .map(({ option: o, dishName }) => ({
              id: o.id,
              dishId: o.dishId,
              dishName,
              extraPaise: o.extraPaise,
              jainFlag: o.jainFlag,
              needsOven: o.needsOven,
              ovenAltText: o.ovenAltText,
            })),
        })),
      addons: parts.addons
        .filter((a) => a.menuId === m.id)
        .map((a) => ({
          id: a.id,
          name: a.name,
          pricePerGuestPaise: a.pricePerGuestPaise,
          note: a.note,
        })),
    })),
  };
}

async function menuOf(db: Db, chefId: string, menuId: string) {
  const menu = (await listMenus(db, chefId)).items.find((m) => m.id === menuId);
  if (!menu) throw new AppError('NOT_FOUND', 404, 'Menu not found');
  return menu;
}

async function assertOwnDishes(db: Db, chefId: string, body: MenuBody) {
  const wanted = [...new Set(body.courses.flatMap((c) => c.options.map((o) => o.dishId)))];
  const own = await repo.ownDishIds(db, chefId, wanted);
  const missing = wanted.filter((id) => !own.has(id));
  if (missing.length) {
    throw new AppError('VALIDATION_FAILED', 400, 'Use dishes from your own list', {
      courses: ['Unknown dish'],
    });
  }
}

/**
 * Children are replaced on every save. Ids the menu already had are kept so a guest's
 * option and add-on picks still match; any other id is treated as new.
 */
function childRows(menuId: string, body: MenuBody, known: Set<string>) {
  const used = new Set<string>();
  const keep = (id: string | undefined) => {
    const next = id && known.has(id) && !used.has(id) ? id : ulid();
    used.add(next);
    return next;
  };
  const courses = body.courses.map((c, position) => ({
    id: keep(c.id),
    menuId,
    name: c.name,
    position,
    options: c.options,
  }));
  return {
    bands: body.bands.map((b) => ({ menuId, ...b })),
    courses: courses.map(({ options: _, ...c }) => c),
    options: courses.flatMap((c) =>
      c.options.map((o, position) => ({ ...o, id: keep(o.id), courseId: c.id, position })),
    ),
    addons: body.addons.map((a) => ({ ...a, id: keep(a.id), menuId })),
  };
}

function insertChildren(db: Db, rows: ReturnType<typeof childRows>): Statement[] {
  const out: Statement[] = [db.insert(menuBands).values(rows.bands)];
  if (rows.courses.length) out.push(db.insert(menuCourses).values(rows.courses));
  for (let i = 0; i < rows.options.length; i += OPTION_ROWS_PER_INSERT) {
    out.push(db.insert(menuOptions).values(rows.options.slice(i, i + OPTION_ROWS_PER_INSERT)));
  }
  if (rows.addons.length) out.push(db.insert(menuAddons).values(rows.addons));
  return out;
}

const run = (db: Db, statements: Statement[]) =>
  db.batch(statements as [Statement, ...Statement[]]);

const menuColumns = (body: MenuBody) => ({
  name: body.name,
  summary: body.summary,
  isLive: body.isLive,
  minBookingPaise: body.minBookingPaise,
  grocerySavingPaise: body.grocerySavingPaise,
  offersJain: body.offersJain,
  offersNog: body.offersNog,
});

export async function createMenu(db: Db, chefId: string, body: MenuBody) {
  await assertOwnDishes(db, chefId, body);
  const id = ulid();
  const sort = (await repo.eventMenus(db, chefId)).length;
  await run(db, [
    db.insert(setMenus).values({ id, chefId, kind: 'event', sort, ...menuColumns(body) }),
    ...insertChildren(db, childRows(id, body, new Set())),
  ]);
  return menuOf(db, chefId, id);
}

export async function updateMenu(db: Db, chefId: string, menuId: string, body: MenuBody) {
  const current = await menuOf(db, chefId, menuId);
  await assertOwnDishes(db, chefId, body);
  const known = new Set([
    ...current.courses.flatMap((c) => [c.id, ...c.options.map((o) => o.id)]),
    ...current.addons.map((a) => a.id),
  ]);
  const courseIds = current.courses.map((c) => c.id);
  await run(db, [
    db
      .update(setMenus)
      .set(menuColumns(body))
      .where(and(eq(setMenus.id, menuId), eq(setMenus.chefId, chefId))),
    ...(courseIds.length
      ? [db.delete(menuOptions).where(inArray(menuOptions.courseId, courseIds))]
      : []),
    db.delete(menuCourses).where(eq(menuCourses.menuId, menuId)),
    db.delete(menuBands).where(eq(menuBands.menuId, menuId)),
    db.delete(menuAddons).where(eq(menuAddons.menuId, menuId)),
    ...insertChildren(db, childRows(menuId, body, known)),
  ]);
  return menuOf(db, chefId, menuId);
}
