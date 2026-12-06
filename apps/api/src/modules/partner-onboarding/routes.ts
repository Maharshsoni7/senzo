import { createRoute, z } from '@hono/zod-openapi';
import {
  DishBody,
  Onboarding,
  PriceResult,
  Problem,
  SaveCookingDaysBody,
  SavePriceBody,
  SaveProfileBody,
  SignatureDish,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import * as onboarding from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const body = <T>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

// Works before a chef row exists; the service 403s steps that need one.
const guarded = { tags: ['partner'], security: [{ bearer: [] }], middleware: [requireAuth] };
const noChef = { 401: problem('Not signed in'), 403: problem('Save your profile first') };
const dishParams = z.object({ dishId: z.string().min(1) });

export const partnerOnboardingRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/onboarding',
      operationId: 'getOnboarding',
      summary: 'Where the chef is in onboarding (C01, C03); chef is null before C01 is saved',
      ...guarded,
      responses: { 200: json('Onboarding', Onboarding), 401: noChef[401] },
    }),
    async (c) => c.json(await onboarding.getOnboarding(c.get('db'), c.get('userId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/profile',
      operationId: 'saveProfile',
      summary: 'Name and look (C01); the first save creates a draft chef',
      ...guarded,
      request: body(SaveProfileBody),
      responses: { 200: json('Onboarding', Onboarding), 401: noChef[401] },
    }),
    async (c) =>
      c.json(await onboarding.saveProfile(c.get('db'), c.get('userId')!, c.req.valid('json')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/dishes',
      operationId: 'addDish',
      summary: 'Add a signature dish (C03); up to 6, each reviewed by ops',
      ...guarded,
      request: body(DishBody),
      responses: {
        201: json('Dish', SignatureDish),
        ...noChef,
        409: problem('Already 6 signature dishes (LIMIT_REACHED)'),
      },
    }),
    async (c) =>
      c.json(
        await onboarding.addDish(c.get('db'), c.env, c.get('userId')!, c.req.valid('json')),
        201,
      ),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/dishes/{dishId}',
      operationId: 'updateDish',
      summary: 'Edit a signature dish; it goes back to review',
      ...guarded,
      request: { params: dishParams, ...body(DishBody) },
      responses: { 200: json('Dish', SignatureDish), ...noChef, 404: problem('No such dish') },
    }),
    async (c) =>
      c.json(
        await onboarding.updateDish(
          c.get('db'),
          c.env,
          c.get('userId')!,
          c.req.valid('param').dishId,
          c.req.valid('json'),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/dishes/{dishId}',
      operationId: 'deleteDish',
      summary: 'Remove a signature dish',
      ...guarded,
      request: { params: dishParams },
      responses: {
        204: { description: 'Removed' },
        ...noChef,
        404: problem('No such dish'),
        409: problem('Used on a set menu (STATE_CONFLICT)'),
      },
    }),
    async (c) => {
      await onboarding.deleteDish(
        c.get('db'),
        c.env,
        c.get('userId')!,
        c.req.valid('param').dishId,
      );
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/price',
      operationId: 'savePrice',
      summary: 'Price per guest (C03), kept as the chef’s Signature menu',
      ...guarded,
      request: body(SavePriceBody),
      responses: { 200: json('Price and what the chef earns', PriceResult), ...noChef },
    }),
    async (c) =>
      c.json(
        await onboarding.savePrice(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('json').pricePerGuestPaise,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/cooking-days',
      operationId: 'saveCookingDays',
      summary: 'Weekdays the chef cooks, lunch and dinner (C03); 0 = Sunday',
      ...guarded,
      request: body(SaveCookingDaysBody),
      responses: { 200: json('Saved days', SaveCookingDaysBody), ...noChef },
    }),
    async (c) =>
      c.json(
        await onboarding.saveCookingDays(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('json').weekdays,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/go-live',
      operationId: 'goLive',
      summary: 'Send the profile for review (C03); dev goes straight to live',
      ...guarded,
      responses: {
        200: json('Onboarding', Onboarding),
        ...noChef,
        409: problem('Already sent or live (STATE_CONFLICT)'),
        422: problem('Steps missing (ONBOARDING_INCOMPLETE); fields.missing lists them'),
      },
    }),
    async (c) => c.json(await onboarding.goLive(c.get('db'), c.env, c.get('userId')!), 200),
  );
