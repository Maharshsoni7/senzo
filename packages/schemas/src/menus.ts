import { z } from 'zod';
import { JainFlag } from './enums';
import { Paise } from './money';

/** Business rules §1: the chef changes the minimum in ₹500 steps. */
export const MIN_BOOKING_STEP_PAISE = 50_000;
export const MAX_BANDS = 5;

const Band = z.object({
  minGuests: z.number().int().min(1),
  maxGuests: z.number().int().min(1),
  pricePerGuestPaise: Paise.min(100),
});

const Option = z.object({
  /** Kept on save so a guest's picks on G22 survive an edit. */
  id: z.string().optional(),
  dishId: z.string(),
  extraPaise: Paise.min(0).default(0),
  jainFlag: JainFlag.default('ok'),
  needsOven: z.boolean().default(false),
  ovenAltText: z.string().trim().max(80).nullable().default(null),
});

const Course = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(30),
  options: z.array(Option).min(1).max(8),
});

const Addon = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(40),
  pricePerGuestPaise: Paise.min(100),
  note: z.string().trim().max(80).nullable().default(null),
});

/** C20. The whole menu is sent on every save; rows without an id are new. */
export const MenuBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    summary: z.string().trim().max(120).nullable().default(null),
    isLive: z.boolean(),
    minBookingPaise: Paise.min(0).refine((p) => p % MIN_BOOKING_STEP_PAISE === 0, 'Use ₹500 steps'),
    grocerySavingPaise: Paise.min(0).default(0),
    offersJain: z.boolean(),
    offersNog: z.boolean(),
    bands: z.array(Band).min(1).max(MAX_BANDS),
    courses: z.array(Course).max(12),
    addons: z.array(Addon).max(10),
  })
  .superRefine((m, ctx) => {
    const bands = [...m.bands].sort((a, b) => a.minGuests - b.minGuests);
    bands.forEach((b, i) => {
      if (b.maxGuests < b.minGuests) {
        ctx.addIssue({ code: 'custom', path: ['bands', i], message: 'Max below min' });
      }
      const prev = bands[i - 1];
      if (prev && b.minGuests !== prev.maxGuests + 1) {
        ctx.addIssue({ code: 'custom', path: ['bands', i], message: 'Bands must follow on' });
      }
      // Business rules §1: bigger groups never pay more per guest.
      if (prev && b.pricePerGuestPaise > prev.pricePerGuestPaise) {
        ctx.addIssue({
          code: 'custom',
          path: ['bands', i],
          message: 'Bigger groups can’t pay more',
        });
      }
    });
    if (m.grocerySavingPaise >= Math.min(...m.bands.map((b) => b.pricePerGuestPaise))) {
      ctx.addIssue({ code: 'custom', path: ['grocerySavingPaise'], message: 'Below the price' });
    }
    if (m.isLive && m.courses.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['courses'], message: 'Add dishes before going live' });
    }
    if (m.offersJain) {
      m.courses.forEach((c, i) => {
        if (c.options.every((o) => o.jainFlag === 'not_jain')) {
          ctx.addIssue({ code: 'custom', path: ['courses', i], message: 'Needs a Jain dish' });
        }
      });
    }
  })
  .meta({ id: 'MenuBody' });
export type MenuBody = z.infer<typeof MenuBody>;
export type MenuBodyInput = z.input<typeof MenuBody>;

export const PartnerMenu = z
  .object({
    id: z.string(),
    name: z.string(),
    summary: z.string().nullable(),
    isLive: z.boolean(),
    minBookingPaise: Paise,
    grocerySavingPaise: Paise,
    offersJain: z.boolean(),
    offersNog: z.boolean(),
    /** `earnPerGuestPaise`: price minus the platform fee and its GST, from the server's fee config. */
    bands: z.array(Band.extend({ earnPerGuestPaise: Paise })),
    courses: z.array(
      Course.extend({
        id: z.string(),
        options: z.array(
          Option.extend({
            id: z.string(),
            dishName: z.string(),
            extraPaise: Paise,
            jainFlag: JainFlag,
            needsOven: z.boolean(),
            ovenAltText: z.string().nullable(),
          }),
        ),
      }),
    ),
    addons: z.array(Addon.extend({ id: z.string(), note: z.string().nullable() })),
  })
  .meta({ id: 'PartnerMenu' });
export type PartnerMenu = z.infer<typeof PartnerMenu>;

export const PartnerMenuList = z
  .object({ items: z.array(PartnerMenu) })
  .meta({ id: 'PartnerMenuList' });
