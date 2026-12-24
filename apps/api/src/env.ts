import type { Db } from './db';
import type { SlotLock } from './durable/slot-lock';
import type { BookingTimerParams } from './workflows/booking-timers';

export type Bindings = {
  DB: D1Database;
  /** Photos in R2 (needs a card on the account, D22); MEDIA_KV is used until it's bound. */
  MEDIA?: R2Bucket;
  MEDIA_KV?: KVNamespace;
  SLOT_LOCK: DurableObjectNamespace<SlotLock>;
  BOOKING_TIMERS: Workflow<BookingTimerParams>;
  ENVIRONMENT: 'development' | 'staging' | 'production';
  JWT_SECRET: string;
  /** HMAC key for OTP and refresh-token hashes. */
  OTP_PEPPER: string;
  TURNSTILE_SECRET: string;
  /** Non-production only: every OTP is this code and no SMS is sent. */
  DEV_FIXED_OTP?: string;
  /** AES-GCM key (32 bytes, base64) for flat numbers, gate notes and bank details. */
  FIELD_ENC_KEY: string;
  /** Google Places + Geocoding; without it non-production uses a fixed list of places. */
  GOOGLE_PLACES_KEY?: string;
  /** Razorpay test keys in dev/staging, live only in production; without them non-production fakes Razorpay. */
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    db: Db;
    /** Set by requireAuth; absent on public routes. */
    userId?: string;
    sessionId?: string;
    /** Set by requireChef on /v1/partner routes. */
    chefId?: string;
  };
};
