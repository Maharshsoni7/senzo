import { z } from 'zod';
import { BookingState, Slot } from './enums';
import { Paise } from './money';
import { QuoteRequest } from './quotes';

/** The quote input for a fixed date and slot; amounts always come from the server. */
export const CreateBookingBody = QuoteRequest.extend({
  date: z.iso.date(),
  slot: Slot,
  addressId: z.string().min(1),
}).meta({ id: 'CreateBookingBody' });
export type CreateBookingBody = z.infer<typeof CreateBookingBody>;

export const CreateBookingResult = z
  .object({
    bookingId: z.string(),
    code: z.string(),
    razorpayOrderId: z.string(),
    amountPaise: Paise,
    keyId: z.string(),
    /** True on the dev API without Razorpay keys: pay through /v1/dev/razorpay instead of the SDK. */
    fake: z.boolean(),
    /** Checkout hold on the slot (epoch ms). */
    expiresAt: z.number().int(),
  })
  .meta({ id: 'CreateBookingResult' });
export type CreateBookingResult = z.infer<typeof CreateBookingResult>;

/** What the Razorpay checkout SDK returns on success. */
export const VerifyPaymentBody = z
  .object({
    razorpayOrderId: z.string().min(1),
    razorpayPaymentId: z.string().min(1),
    razorpaySignature: z.string().min(1),
  })
  .meta({ id: 'VerifyPaymentBody' });
export type VerifyPaymentBody = z.infer<typeof VerifyPaymentBody>;

export const PaymentStatusView = z
  .object({
    bookingId: z.string(),
    /** `payment_pending` until both the signature and the captured webhook are in. */
    state: BookingState,
    paid: z.boolean(),
  })
  .meta({ id: 'PaymentStatusView' });
export type PaymentStatusView = z.infer<typeof PaymentStatusView>;
