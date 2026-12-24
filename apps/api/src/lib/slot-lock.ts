import type { Slot } from '@senzo/schemas';
import type { Bindings } from '../env';

// Apart from src/durable so route code never loads cloudflare:workers (OpenAPI export runs in Node).
export const slotLock = (env: Bindings, chefId: string, date: string, slot: Slot) =>
  env.SLOT_LOCK.get(env.SLOT_LOCK.idFromName(`${chefId}:${date}:${slot}`));
