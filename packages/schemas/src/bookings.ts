import { z } from 'zod';
import {
  Actor,
  AddressLabel,
  BookingState,
  BookingSubStatus,
  FoodRule,
  GroceriesBy,
  JobOtpKind,
  Slot,
} from './enums';
import { ChefFigure } from './discovery';
import { Paise } from './money';

export const BookingScope = z.enum(['upcoming', 'past']);
export type BookingScope = z.infer<typeof BookingScope>;

export const BookingListQuery = z.object({
  scope: BookingScope.default('upcoming'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type BookingListQuery = z.infer<typeof BookingListQuery>;

/** The code the guest reads out to the chef; present only while it is due. */
export const JobOtp = z
  .object({ kind: JobOtpKind, code: z.string().regex(/^\d{4}$/) })
  .meta({ id: 'JobOtp' });

export const BookingSummary = z
  .object({
    id: z.string(),
    code: z.string(),
    state: BookingState,
    subStatus: BookingSubStatus.nullable(),
    /** IST calendar date. */
    date: z.iso.date(),
    slot: Slot,
    startsAt: z.iso.datetime(),
    guests: z.number().int(),
    chef: z.object({
      id: z.string(),
      slug: z.string(),
      displayName: z.string(),
      figure: ChefFigure.nullable(),
    }),
    menuName: z.string().nullable(),
    totalPaise: Paise,
    /** The guest has rated the chef (G13). */
    reviewed: z.boolean(),
    otp: JobOtp.nullable(),
  })
  .meta({ id: 'BookingSummary' });
export type BookingSummary = z.infer<typeof BookingSummary>;

export const BookingList = z
  .object({ items: z.array(BookingSummary), nextCursor: z.string().nullable() })
  .meta({ id: 'BookingList' });
export type BookingList = z.infer<typeof BookingList>;

/** The latest reschedule request; `expired` when the chef didn't answer in 2 h. */
export const RescheduleView = z
  .object({
    date: z.iso.date(),
    slot: Slot,
    status: z.enum(['pending', 'accepted', 'declined', 'expired']),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'RescheduleView' });
export type RescheduleView = z.infer<typeof RescheduleView>;

export const BookingDetail = BookingSummary.extend({
  foodRule: FoodRule,
  groceriesBy: GroceriesBy,
  etaMinutes: z.number().int().nullable(),
  /** When the chef tapped "on my way"; arrival ≈ this + etaMinutes. */
  onTheWayAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  doneAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  cancelledBy: Actor.nullable(),
  /** The guest's own rating of the chef, once given (G13). */
  myReview: z.object({ stars: z.number().int() }).nullable(),
  /** Free once, up to 48 h before (G16). */
  canReschedule: z.boolean(),
  reschedule: RescheduleView.nullable(),
  address: z.object({ label: AddressLabel, line1: z.string(), area: z.string().nullable() }),
  items: z.array(z.object({ course: z.string().nullable(), dishName: z.string() })),
  price: z.object({
    menuTotalPaise: Paise,
    convenienceFeePaise: Paise,
    feeGstPaise: Paise,
    processingFeePaise: Paise,
    promoPaise: Paise,
    walletPaise: Paise,
    totalPaise: Paise,
  }),
}).meta({ id: 'BookingDetail' });
export type BookingDetail = z.infer<typeof BookingDetail>;

export const CancellationQuote = z
  .object({
    window: z.enum(['full', 'half', 'none']),
    paidPaise: Paise,
    refund: z.object({ totalPaise: Paise, toCardPaise: Paise, toWalletPaise: Paise }),
    /** Window edges, so G16 can mark "you are here" on the policy. */
    fullRefundUntil: z.iso.datetime(),
    halfRefundUntil: z.iso.datetime(),
  })
  .meta({ id: 'CancellationQuote' });
export type CancellationQuote = z.infer<typeof CancellationQuote>;

export const CancelBookingBody = z
  .object({ reason: z.string().trim().max(200).optional() })
  .meta({ id: 'CancelBookingBody' });

export const CancelResult = z
  .object({ booking: BookingDetail, refund: CancellationQuote.shape.refund })
  .meta({ id: 'CancelResult' });
export type CancelResult = z.infer<typeof CancelResult>;

export const RescheduleBody = z
  .object({ date: z.iso.date(), slot: Slot })
  .meta({ id: 'RescheduleBody' });
