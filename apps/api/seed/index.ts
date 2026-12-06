import { is, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Db } from '../src/db';
import { schema } from '../src/db';
import { buildData } from './data';
import { makeIds, type SeedIds } from './ids';

export { makeIds, type SeedIds };

/** Lets the wipe run in any order; FKs are checked at commit. */
export const DEFER_FKS = 'PRAGMA defer_foreign_keys = on';

const allTables = Object.values(schema).filter((v) => is(v, SQLiteTable)) as SQLiteTable[];

/** Wipe every table, then insert parents first. One row per insert: D1 caps a query at 100 bound parameters. */
export function seedStatements(db: Db, ids: SeedIds) {
  const data = buildData(ids);
  const plan: [SQLiteTable, object[]][] = [
    [schema.users, data.users],
    [schema.serviceAreas, data.serviceAreas],
    [schema.chefs, data.chefs],
    [schema.chefCuisines, data.chefCuisines],
    [schema.chefFoodRules, data.chefFoodRules],
    [schema.chefOccasions, data.chefOccasions],
    [schema.cookingDays, data.cookingDays],
    [schema.chefProofs, data.chefProofs],
    [schema.dishes, data.dishes],
    [schema.setMenus, data.setMenus],
    [schema.menuBands, data.menuBands],
    [schema.menuCourses, data.menuCourses],
    [schema.menuOptions, data.menuOptions],
    [schema.menuAddons, data.menuAddons],
    [schema.addresses, data.addresses],
    [schema.foodProfiles, data.foodProfiles],
    [schema.bookings, data.bookings],
    [schema.bookingItems, data.bookingItems],
    [schema.bookingEvents, data.bookingEvents],
    [schema.tips, data.tips],
    [schema.reviews, data.reviews],
    [schema.promoCodes, data.promoCodes],
    [schema.ledgerAccounts, data.ledgerAccounts],
    [schema.searchSynonyms, data.searchSynonyms],
  ];
  return [
    ...allTables.map((table) => db.delete(table)),
    ...plan.flatMap(([table, rows]) => rows.map((row) => db.insert(table).values(row))),
  ];
}

/** Wipes every table (all data, not just seeded rows) and loads the demo data with fresh ids. */
export async function seed(db: Db) {
  const ids = makeIds();
  const statements = [db.run(sql.raw(DEFER_FKS)), ...seedStatements(db, ids)] as unknown as [
    BatchItem<'sqlite'>,
    ...BatchItem<'sqlite'>[],
  ];
  await db.batch(statements);
  return { ids, statements: statements.length };
}
