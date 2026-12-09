import type { Db } from '../../db';
import { AppError } from '../../lib/errors';
import * as repo from './repo';

export async function getPartnerMe(db: Db, chefId: string) {
  const chef = await repo.chefProfile(db, chefId);
  if (!chef) throw new AppError('NOT_FOUND', 404, 'Chef not found');
  return {
    ...chef,
    pausedUntil: chef.pausedUntil === null ? null : new Date(chef.pausedUntil).toISOString(),
  };
}
