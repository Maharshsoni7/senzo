import {
  createBooking,
  devPayOrder,
  getBookingPayment,
  verifyBookingPayment,
  type CreateBookingBody,
  type CreateBookingResult,
  type VerifyPaymentBody,
} from '@senzo/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';

export class PaymentCancelled extends Error {}

type SdkSuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

// Required lazily: the SDK touches native modules on import, which Expo Go doesn't have.
async function openRazorpay(c: CreateBookingResult): Promise<VerifyPaymentBody> {
  const { default: RazorpayCheckout } = (await import('react-native-razorpay')) as {
    default: { open(options: object): Promise<SdkSuccess> };
  };
  try {
    const r = await RazorpayCheckout.open({
      key: c.keyId,
      order_id: c.razorpayOrderId,
      amount: c.amountPaise,
      currency: 'INR',
      name: 'Senzo',
      description: c.code,
      theme: { color: '#B8361F' },
    });
    return {
      razorpayOrderId: r.razorpay_order_id,
      razorpayPaymentId: r.razorpay_payment_id,
      razorpaySignature: r.razorpay_signature,
    };
  } catch {
    throw new PaymentCancelled();
  }
}

/** Same body → same key, so pressing Pay again after a failed payment reuses the booking and order. */
function keyFor(visit: string, body: CreateBookingBody | null) {
  const text = JSON.stringify(body);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${visit}-${(h >>> 0).toString(36)}`;
}

export function useCheckout(body: CreateBookingBody | null) {
  const client = useQueryClient();
  const visit = useRef(`co-${Date.now().toString(36)}`).current;
  const key = useMemo(() => keyFor(visit, body), [visit, body]);

  return useMutation({
    mutationFn: async () => {
      if (!body) throw new Error('Checkout is incomplete');
      const created = await createBooking(body, { headers: { 'Idempotency-Key': key } });
      const paid = created.fake
        ? await devPayOrder(created.razorpayOrderId)
        : await openRazorpay(created);
      const status = await verifyBookingPayment(created.bookingId, paid);
      return { ...created, status };
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['bookings'] }),
  });
}

/** Polls until the captured webhook has landed too. */
export const usePaymentStatus = (bookingId: string) =>
  useQuery({
    queryKey: ['booking', bookingId, 'payment'],
    queryFn: () => getBookingPayment(bookingId),
    refetchInterval: (q) => (q.state.data?.state === 'payment_pending' ? 3_000 : false),
  });
