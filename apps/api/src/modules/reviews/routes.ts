import { createRoute, z } from '@hono/zod-openapi';
import { Problem, RateGuestBody, ReviewChefBody, ReviewResult } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import { rateGuest, reviewChef } from './service';

const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const body = <T>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});
const params = z.object({ bookingId: z.string().min(1) });
const responses = {
  201: { description: 'Saved', content: { 'application/json': { schema: ReviewResult } } },
  401: problem('Not signed in'),
  404: problem('No such booking for you'),
  409: problem('Not finished yet, or already rated (STATE_CONFLICT)'),
};

export const guestReviewRoutes = createRouter().openapi(
  createRoute({
    method: 'post',
    path: '/{bookingId}/review',
    operationId: 'reviewChef',
    summary: 'Rate the chef after a finished job (G13); shown on the chef profile',
    tags: ['bookings'],
    security: [{ bearer: [] }],
    middleware: [requireAuth],
    request: { params, ...body(ReviewChefBody) },
    responses,
  }),
  async (c) =>
    c.json(
      await reviewChef(
        c.get('db'),
        c.get('userId')!,
        c.req.valid('param').bookingId,
        c.req.valid('json'),
      ),
      201,
    ),
);

export const partnerReviewRoutes = createRouter().openapi(
  createRoute({
    method: 'post',
    path: '/{bookingId}/rate-guest',
    operationId: 'rateGuest',
    summary: 'Rate the guest privately (C15); the guest is never told',
    tags: ['partner'],
    security: [{ bearer: [] }],
    middleware: [requireAuth, requireChef],
    request: { params, ...body(RateGuestBody) },
    responses: { ...responses, 403: problem('Not a chef account') },
  }),
  async (c) =>
    c.json(
      await rateGuest(
        c.get('db'),
        c.get('chefId')!,
        c.req.valid('param').bookingId,
        c.req.valid('json'),
      ),
      201,
    ),
);
