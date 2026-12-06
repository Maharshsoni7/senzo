import { z } from 'zod';

export const ReviewChefBody = z
  .object({
    stars: z.number().int().min(1).max(5),
    text: z.string().trim().max(500).optional(),
  })
  .meta({ id: 'ReviewChefBody' });
export type ReviewChefBody = z.infer<typeof ReviewChefBody>;

/** C15 tags; stable keys, labels live in the apps. The last three are complaints. */
export const GuestTag = z.enum([
  'kitchen_ready',
  'friendly',
  'clear_instructions',
  'paid_tip',
  'kitchen_not_ready',
  'extra_work',
  'rude',
]);
export type GuestTag = z.infer<typeof GuestTag>;

/** Private: only Senzo's team sees it; the guest is never told. */
export const RateGuestBody = z
  .object({
    stars: z.number().int().min(1).max(5),
    tags: z.array(GuestTag).max(GuestTag.options.length),
    note: z.string().trim().max(500).optional(),
    doNotMatch: z.boolean(),
  })
  .meta({ id: 'RateGuestBody' });
export type RateGuestBody = z.infer<typeof RateGuestBody>;

export const ReviewResult = z
  .object({ id: z.string(), stars: z.number().int() })
  .meta({ id: 'ReviewResult' });
