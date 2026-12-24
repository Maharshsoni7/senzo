import { ulid } from 'ulidx';
import type { Bindings } from '../env';
import { AppError } from '../lib/errors';
import { hmacSha256Hex, safeEqual } from '../lib/crypto';
import { log } from '../lib/log';

const API = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 8_000;

/** Fake mode (no keys outside production) signs with these, so tests and the dev pay route match. */
export const FAKE_KEYS = {
  keyId: 'rzp_test_fake',
  keySecret: 'fake-key-secret',
  webhookSecret: 'fake-webhook-secret',
};

export interface RazorpayClient {
  keyId: string;
  fake: boolean;
  createOrder(amountPaise: number, receipt: string): Promise<{ id: string }>;
  /** `idempotencyKey` goes to Razorpay as X-Refund-Idempotency, so a retry never refunds twice. */
  createRefund(
    paymentId: string,
    amountPaise: number,
    note: string,
    idempotencyKey: string,
  ): Promise<{ id: string }>;
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): Promise<boolean>;
  verifyWebhookSignature(rawBody: string, signature: string): Promise<boolean>;
}

function keysFor(env: Bindings) {
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET) {
    return {
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      fake: false,
    };
  }
  if (env.ENVIRONMENT === 'production') {
    throw new AppError('INTERNAL', 503, 'Payments are not configured');
  }
  return { ...FAKE_KEYS, fake: true };
}

export function razorpay(env: Bindings): RazorpayClient {
  const keys = keysFor(env);
  const auth = `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`;

  async function post<T>(
    path: string,
    body: unknown,
    extra: Record<string, string> = {},
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json', ...extra },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => null);
      if (res?.ok) return (await res.json()) as T;
      if (attempt === 0 && (!res || res.status >= 500)) continue;
      log.error('razorpay call failed', { path, status: res?.status });
      throw new AppError('INTERNAL', 502, 'Payment provider is unavailable, try again');
    }
  }

  const matches = async (secret: string, message: string, signature: string) =>
    safeEqual(await hmacSha256Hex(secret, message), signature);

  return {
    keyId: keys.keyId,
    fake: keys.fake,
    createOrder: (amountPaise, receipt) =>
      keys.fake
        ? Promise.resolve({ id: `order_fake_${ulid()}` })
        : post('/orders', { amount: amountPaise, currency: 'INR', receipt }),
    createRefund: (paymentId, amountPaise, note, idempotencyKey) =>
      keys.fake
        ? Promise.resolve({ id: `rfnd_fake_${idempotencyKey}` })
        : post(
            `/payments/${paymentId}/refund`,
            { amount: amountPaise, notes: { reason: note } },
            { 'X-Refund-Idempotency': idempotencyKey },
          ),
    verifyPaymentSignature: (orderId, paymentId, signature) =>
      matches(keys.keySecret, `${orderId}|${paymentId}`, signature),
    verifyWebhookSignature: (rawBody, signature) => matches(keys.webhookSecret, rawBody, signature),
  };
}
