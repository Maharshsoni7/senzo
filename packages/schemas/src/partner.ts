import { z } from 'zod';
import { ChefFigure } from './discovery';
import { BookingState, BookingSubStatus, ChefStatus, FoodRule, GroceriesBy, Slot } from './enums';
import { Paise } from './money';
import { RescheduleView } from './bookings';

export const PartnerBookingScope = z.enum(['requests', 'upcoming', 'past']);
export type PartnerBookingScope = z.infer<typeof PartnerBookingScope>;

/** How a past job ended, as C16 groups it. */
export const PartnerJobOutcome = z.enum(['completed', 'cancelled', 'no_show']);
export type PartnerJobOutcome = z.infer<typeof PartnerJobOutcome>;

export const PartnerBookingListQuery = z.object({
  scope: PartnerBookingScope.default('upcoming'),
  /** Only with scope=past. */
  outcome: PartnerJobOutcome.optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PartnerBookingListQuery = z.infer<typeof PartnerBookingListQuery>;

export const PartnerBookingSummary = z
  .object({
    id: z.string(),
    code: z.string(),
    state: BookingState,
    subStatus: BookingSubStatus.nullable(),
    /** IST calendar date. */
    date: z.iso.date(),
    slot: Slot,
    startsAt: z.iso.datetime(),
    /** Serving time minus 2 h. */
    arriveBy: z.iso.datetime(),
    /** Set while the request waits for an answer. */
    acceptBy: z.iso.datetime().nullable(),
    guests: z.number().int(),
    /** "Rahul D." */
    guestName: z.string(),
    area: z.string(),
    menuName: z.string().nullable(),
    foodRule: FoodRule,
    menuTotalPaise: Paise,
    /** Platform fee plus the GST on it. */
    feesPaise: Paise,
    /** Chef share, reduced for cancellations and no-shows. Tips not included. */
    earningsPaise: Paise,
    tipPaise: Paise,
    /** The guest's rating of the chef, once given. */
    guestStars: z.number().int().min(1).max(5).nullable(),
    /** Set for past jobs only. */
    outcome: PartnerJobOutcome.nullable(),
    /** The guest asked for a new time and the chef hasn't answered yet (G16). */
    rescheduleAsked: z.boolean(),
  })
  .meta({ id: 'PartnerBookingSummary' });
export type PartnerBookingSummary = z.infer<typeof PartnerBookingSummary>;

export const PartnerBookingList = z
  .object({ items: z.array(PartnerBookingSummary), nextCursor: z.string().nullable() })
  .meta({ id: 'PartnerBookingList' });

export const PartnerBookingDetail = PartnerBookingSummary.extend({
  /** The chef has rated this guest (C15). */
  guestRated: z.boolean(),
  groceriesBy: GroceriesBy,
  etaMinutes: z.number().int().nullable(),
  allergiesAckAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  doneAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  /** First "I'm at the door" log (C14). */
  atDoorAt: z.iso.datetime().nullable(),
  reschedule: RescheduleView.nullable(),
  /** When the chef may mark a guest no-show; null until the door is logged. */
  noShowFrom: z.iso.datetime().nullable(),
  items: z.array(z.object({ course: z.string().nullable(), dishName: z.string() })),
  foodProfile: z.object({
    allergies: z.array(z.string()),
    jainCount: z.number().int().nullable(),
    noOnionGarlic: z.boolean(),
    notes: z.string().nullable(),
  }),
  kitchen: z
    .object({ gas: z.boolean(), oven: z.boolean(), mixer: z.boolean(), fridge: z.boolean() })
    .nullable(),
  /** Street, pincode and coordinates only after accepting, until 24 h after the job. */
  address: z.object({
    unlocked: z.boolean(),
    area: z.string(),
    city: z.string(),
    line1: z.string().nullable(),
    pincode: z.string().nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
    /** Flat, floor and gate notes, decrypted only while unlocked. */
    flat: z.string().nullable(),
    gateNotes: z.string().nullable(),
  }),
}).meta({ id: 'PartnerBookingDetail' });
export type PartnerBookingDetail = z.infer<typeof PartnerBookingDetail>;

export const AcceptBookingBody = z
  .object({ allergiesAck: z.literal(true, { error: "Confirm you've read the allergies" }) })
  .meta({ id: 'AcceptBookingBody' });

export const DeclineBookingBody = z
  .object({ reason: z.string().trim().max(200).optional() })
  .meta({ id: 'DeclineBookingBody' });

export const OnMyWayBody = z
  .object({ etaMinutes: z.union([z.literal(15), z.literal(30), z.literal(45)]) })
  .meta({ id: 'OnMyWayBody' });

const JobCode = z.string().regex(/^\d{4}$/, 'Enter the 4-digit code');

export const StartJobBody = z
  .object({
    otp: JobCode,
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .meta({ id: 'StartJobBody' });

export const FinishJobBody = z.object({ otp: JobCode }).meta({ id: 'FinishJobBody' });

export const DoorLogBody = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .meta({ id: 'DoorLogBody' });

export const PartnerMe = z
  .object({
    id: z.string(),
    displayName: z.string(),
    figure: ChefFigure.nullable(),
    status: ChefStatus,
    /** Set while paused for 1 or 2 weeks; null when paused until resumed. */
    pausedUntil: z.iso.datetime().nullable(),
    ratingAvg: z.number().nullable(),
    ratingCount: z.number().int(),
    jobsDone: z.number().int(),
  })
  .meta({ id: 'PartnerMe' });
export type PartnerMe = z.infer<typeof PartnerMe>;

export const PauseBody = z
  .object({ duration: z.enum(['1w', '2w', 'until_resumed']) })
  .meta({ id: 'PauseBody' });

/** C19: what stops the chef from deleting the account right now. */
export const DeletionCheck = z
  .object({
    canDelete: z.boolean(),
    upcoming: z.array(z.object({ code: z.string(), date: z.iso.date() })),
    pendingPayoutPaise: Paise,
  })
  .meta({ id: 'DeletionCheck' });

export const DeleteAccountBody = z
  .object({ confirm: z.literal('DELETE', { error: 'Type DELETE to confirm' }) })
  .meta({ id: 'DeleteAccountBody' });
