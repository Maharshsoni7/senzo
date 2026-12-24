// Every fee, rate and rounding rule from docs/business-rules.md §1–2 (D24). Change only with that doc.

export const FEES = {
  /** Guest platform fee per booking, GST included. */
  guestPlatformFeePaise: 1_000,
  /** Chef platform fee per accepted booking, GST included, taken from the chef's share. */
  chefPlatformFeePaise: 1_000,
  platformFeeGstBps: 1800,

  /** Razorpay 2% + 18% GST. The guest pays it as "Payment processing", rounded up to the rupee. */
  gatewayRateBps: 236,

  /** One-off, added to menu_total when the guest has no gas or induction. */
  inductionPaise: 20_000,
} as const;
