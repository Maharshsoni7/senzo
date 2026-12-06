import { Slot } from '@senzo/schemas';
import { and, eq, gte, inArray, lte, or } from 'drizzle-orm';
import type { Db } from '../../db';
import { availability, bookings, chefs, cookingDays } from '../../db/schema';
import { CHECKOUT_LOCK_MS } from '../../config/policy';
import { AppError } from '../../lib/errors';
import { istDate } from '../../lib/time';
import { monthAvailability, slotStatus, type AvailabilityInput } from './rules';

async function load(db: Db, chefId: string, from: string, to: string, now: number) {
  const [[chef], weekly, overrides, held] = await db.batch([
    db.select({ status: chefs.status }).from(chefs).where(eq(chefs.id, chefId)),
    db.select().from(cookingDays).where(eq(cookingDays.chefId, chefId)),
    db
      .select()
      .from(availability)
      .where(
        and(
          eq(availability.chefId, chefId),
          gte(availability.date, from),
          lte(availability.date, to),
        ),
      ),
    db
      .select({ date: bookings.date, slot: bookings.slot })
      .from(bookings)
      .where(
        and(
          eq(bookings.chefId, chefId),
          gte(bookings.date, from),
          lte(bookings.date, to),
          or(
            inArray(bookings.state, ['requested', 'confirmed', 'in_progress']),
            and(
              eq(bookings.state, 'payment_pending'),
              gte(bookings.createdAt, now - CHECKOUT_LOCK_MS),
            ),
          ),
        ),
      ),
  ]);
  if (!chef) throw new AppError('NOT_FOUND', 404, 'Chef not found');

  return {
    chefLive: chef.status === 'live',
    weekly: new Map(weekly.map((d) => [d.weekday, d.slots])),
    overrides: new Map(overrides.map((o) => [`${o.date}:${o.slot}`, o.state])),
    busy: new Set(held.map((b) => `${b.date}:${b.slot}`)),
    now,
  } satisfies Omit<AvailabilityInput, 'month'>;
}

export async function chefMonth(
  db: Db,
  chefId: string,
  month: string,
  now = Date.now(),
  { asLive = false } = {},
) {
  const inputs = await load(db, chefId, `${month}-01`, `${month}-31`, now);
  if (asLive) inputs.chefLive = true;
  return { chefId, month, days: monthAvailability({ ...inputs, month }) };
}

/** Throws SLOT_TAKEN or SLOT_UNAVAILABLE unless the chef can take this date and slot. */
export async function assertSlotOpen(
  db: Db,
  chefId: string,
  date: string,
  slot: Slot,
  now = Date.now(),
) {
  const status = slotStatus(date, slot, await load(db, chefId, date, date, now));
  if (status === 'booked')
    throw new AppError('SLOT_TAKEN', 409, 'The chef is booked for this slot');
  if (status === 'off')
    throw new AppError('SLOT_UNAVAILABLE', 409, 'The chef isn’t cooking at this time');
}

/** How far ahead a chef can change their calendar (C10). */
export const CALENDAR_DAYS_AHEAD = 90;

/**
 * Off: every slot that date is off. On: back to the weekly pattern, or lunch and dinner if the
 * chef doesn't usually cook that weekday. Days with a booking or checkout can't change.
 */
export async function setDay(
  db: Db,
  chefId: string,
  date: string,
  open: boolean,
  now = Date.now(),
) {
  const today = istDate(now);
  const last = istDate(now + CALENDAR_DAYS_AHEAD * 86_400_000);
  if (date < today || date > last) {
    throw new AppError('VALIDATION_FAILED', 400, `Pick a date from today to ${last}`, {
      date: ['Out of range'],
    });
  }
  const inputs = await load(db, chefId, date, date, now);
  if (Slot.options.some((s) => inputs.busy.has(`${date}:${s}`))) {
    throw new AppError('SLOT_TAKEN', 409, 'You have a booking that day');
  }
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const usual = inputs.weekly.get(weekday) ?? [];
  const forDate = and(eq(availability.chefId, chefId), eq(availability.date, date));
  const set = (slots: Slot[], state: 'open' | 'off') =>
    slots.map((slot) => db.insert(availability).values({ chefId, date, slot, state }));

  await db.batch([
    db.delete(availability).where(forDate),
    ...(open
      ? usual.length === 0
        ? set(['lunch', 'dinner'], 'open')
        : []
      : set([...Slot.options], 'off')),
  ]);
  return chefMonth(db, chefId, date.slice(0, 7), now, { asLive: true });
}
