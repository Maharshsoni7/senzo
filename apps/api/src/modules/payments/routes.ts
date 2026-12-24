import { createRoute, z } from '@hono/zod-openapi';
import {
  CreateBookingBody,
  CreateBookingResult,
  PaymentStatusView,
  Problem,
  VerifyPaymentBody,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { idempotency } from '../../middleware/idempotency';
import {
  createBooking,
  fakePay,
  handleRazorpayWebhook,
  paymentStatus,
  verifyPayment,
} from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const bookingParam = z.object({ bookingId: z.string().min(1) });

export const checkoutRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/',
      operationId: 'createBooking',
      tags: ['bookings'],
      summary: 'Start checkout: price on the server, hold the slot, open a Razorpay order (G09)',
      security: [{ bearer: [] }],
      middleware: [requireAuth, idempotency] as const,
      request: {
        headers: z.object({ 'idempotency-key': z.string().min(8).max(128) }),
        body: { required: true, content: { 'application/json': { schema: CreateBookingBody } } },
      },
      responses: {
        201: json('Booking waiting for payment', CreateBookingResult),
        400: problem('Missing Idempotency-Key or bad body'),
        401: problem('Not signed in'),
        404: problem('No such menu or address'),
        409: problem(
          'Slot booked (SLOT_TAKEN), off (SLOT_UNAVAILABLE) or held by another checkout (SLOT_LOCKED)',
        ),
        422: problem('Below the chef minimum, bad promo, or Idempotency-Key reused'),
      },
    }),
    async (c) =>
      c.json(await createBooking(c.env, c.get('db'), c.get('userId')!, c.req.valid('json')), 201),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/{bookingId}/payment/verify',
      operationId: 'verifyBookingPayment',
      tags: ['bookings'],
      summary: "Send the checkout SDK's result; paid also needs Razorpay's captured webhook",
      security: [{ bearer: [] }],
      middleware: [requireAuth] as const,
      request: {
        params: bookingParam,
        body: { required: true, content: { 'application/json': { schema: VerifyPaymentBody } } },
      },
      responses: {
        200: json('Payment state', PaymentStatusView),
        400: problem('Signature does not match (PAYMENT_SIGNATURE_INVALID)'),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
      },
    }),
    async (c) =>
      c.json(
        await verifyPayment(
          c.env,
          c.get('db'),
          c.get('userId')!,
          c.req.valid('param').bookingId,
          c.req.valid('json'),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{bookingId}/payment',
      operationId: 'getBookingPayment',
      tags: ['bookings'],
      summary: 'Whether the booking is paid yet (G10 polls this)',
      security: [{ bearer: [] }],
      middleware: [requireAuth] as const,
      request: { params: bookingParam },
      responses: {
        200: json('Payment state', PaymentStatusView),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
      },
    }),
    async (c) =>
      c.json(
        await paymentStatus(c.get('db'), c.get('userId')!, c.req.valid('param').bookingId),
        200,
      ),
  );

const FakePayResult = VerifyPaymentBody.meta({ id: 'FakePayResult' });

export const devPaymentRoutes = createRouter().openapi(
  createRoute({
    method: 'post',
    path: '/orders/{orderId}/pay',
    operationId: 'devPayOrder',
    tags: ['dev'],
    summary:
      'Development API without Razorpay keys only: pay an order as the SDK and webhook would',
    security: [{ bearer: [] }],
    middleware: [requireAuth] as const,
    request: { params: z.object({ orderId: z.string().min(1) }) },
    responses: {
      200: json('What the SDK would return; send it to payment/verify', FakePayResult),
      401: problem('Not signed in'),
      404: problem('Not the development API, keys are set, or no such order'),
    },
  }),
  async (c) =>
    c.json(await fakePay(c.env, c.get('db'), c.get('userId')!, c.req.valid('param').orderId), 200),
);

// Not in the OpenAPI spec: Razorpay calls it, not our apps.
export const webhookRoutes = createRouter().post('/razorpay', async (c) => {
  await handleRazorpayWebhook(
    c.env,
    c.get('db'),
    await c.req.text(),
    c.req.header('X-Razorpay-Signature') ?? '',
    c.req.header('X-Razorpay-Event-Id'),
  );
  return c.json({ ok: true }, 200);
});
