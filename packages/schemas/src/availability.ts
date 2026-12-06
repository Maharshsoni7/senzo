import { z } from 'zod';

export const SlotStatus = z.enum(['open', 'booked', 'off']);

export const ChefMonthAvailability = z
  .object({
    chefId: z.string(),
    month: z.string(),
    days: z.array(
      z.object({
        date: z.iso.date(),
        /** At least one slot is open. */
        open: z.boolean(),
        slots: z.object({ lunch: SlotStatus, dinner: SlotStatus, late: SlotStatus }),
      }),
    ),
  })
  .meta({ id: 'ChefMonthAvailability' });
export type ChefMonthAvailability = z.infer<typeof ChefMonthAvailability>;

export const MonthQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM'),
});

/** C10: switch a whole day off, or back on. */
export const SetDayAvailabilityBody = z
  .object({ date: z.iso.date(), open: z.boolean() })
  .meta({ id: 'SetDayAvailabilityBody' });
