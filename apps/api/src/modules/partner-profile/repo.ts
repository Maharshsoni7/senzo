import { eq } from 'drizzle-orm';
import type { Db } from '../../db';
import { chefs } from '../../db/schema';

export const chefProfile = (db: Db, chefId: string) =>
  db
    .select({
      id: chefs.id,
      displayName: chefs.displayName,
      figure: chefs.figure,
      status: chefs.status,
      pausedUntil: chefs.pausedUntil,
      ratingAvg: chefs.ratingAvg,
      ratingCount: chefs.ratingCount,
      jobsDone: chefs.jobsDone,
    })
    .from(chefs)
    .where(eq(chefs.id, chefId))
    .get();
