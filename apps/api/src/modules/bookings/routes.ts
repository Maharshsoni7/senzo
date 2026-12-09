import { createRoute, z } from '@hono/zod-openapi';
import {
  BookingDetail,
  BookingList,
  BookingListQuery,
  CancelBookingBody,
  CancellationQuote,
  CancelResult,
  Problem,
} from '@senzo/schemas';
import { requireAuth } from '../../middleware/auth';
import { idempotency } from '../../middleware/idempotency';
import { createRouter } from '../../lib/router';
import { cancelBooking, cancellationQuote, getGuestBooking, listGuestBookings } from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});

export const bookingRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'listMyBookings',
      tags: ['bookings'],
      summary: "The guest's bookings, coming up or past (G11)",
      security: [{ bearer: [] }],
      middleware: [requireAuth] as const,
      request: { query: BookingListQuery },
      responses: { 200: json('Bookings', BookingList), 401: problem('Not signed in') },
    }),
    async (c) =>
      c.json(
        await listGuestBookings(
          c.get('db'),
          c.env.OTP_PEPPER,
          c.get('userId')!,
          c.req.valid('query'),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{bookingId}',
      operationId: 'getMyBooking',
      tags: ['bookings'],
      summary: 'One booking with its live status and the start/finish code when due (G12)',
      security: [{ bearer: [] }],
      middleware: [requireAuth] as const,
      request: { params: z.object({ bookingId: z.string().min(1) }) },
      responses: {
        200: json('Booking', BookingDetail),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
      },
    }),
    async (c) =>
      c.json(
        await getGuestBooking(
          c.get('db'),
          c.env.OTP_PEPPER,
          c.get('userId')!,
          c.req.valid('param').bookingId,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{bookingId}/cancellation-quote',
      operationId: 'getCancellationQuote',
      tags: ['bookings'],
      summary: 'What the guest gets back if they cancel now (G16)',
      security: [{ bearer: [] }],
      middleware: [requireAuth] as const,
      request: { params: z.object({ bookingId: z.string().min(1) }) },
      responses: {
        200: json('Refund by policy, as of now', CancellationQuote),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
        409: problem(
          'Already started or not cancellable (POLICY_WINDOW_CLOSED, INVALID_TRANSITION)',
        ),
      },
    }),
    async (c) =>
      c.json(
        await cancellationQuote(c.get('db'), c.get('userId')!, c.req.valid('param').bookingId),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/{bookingId}/cancel',
      operationId: 'cancelMyBooking',
      tags: ['bookings'],
      summary: 'Cancel with the refund from the policy; needs an Idempotency-Key (G16)',
      security: [{ bearer: [] }],
      middleware: [requireAuth, idempotency] as const,
      request: {
        params: z.object({ bookingId: z.string().min(1) }),
        headers: z.object({ 'idempotency-key': z.string().min(8).max(128) }),
        body: { required: true, content: { 'application/json': { schema: CancelBookingBody } } },
      },
      responses: {
        200: json('The cancelled booking and its refund', CancelResult),
        400: problem('Missing Idempotency-Key or bad body'),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
        409: problem('Already started, not cancellable, or changed meanwhile'),
        422: problem('Idempotency-Key reused with a different body (IDEMPOTENCY_KEY_REUSED)'),
      },
    }),
    async (c) =>
      c.json(
        await cancelBooking(
          c.get('db'),
          c.env.OTP_PEPPER,
          c.get('userId')!,
          c.req.valid('param').bookingId,
          c.req.valid('json').reason,
        ),
        200,
      ),
  );
