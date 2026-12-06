import { createRoute } from '@hono/zod-openapi';
import { ChefMonthAvailability, MonthQuery, Problem, SetDayAvailabilityBody } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import { chefMonth, setDay } from './service';

const month = {
  description: 'One entry per day',
  content: { 'application/json': { schema: ChefMonthAvailability } },
};
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const guarded = {
  tags: ['partner'],
  security: [{ bearer: [] }],
  middleware: [requireAuth, requireChef],
};

export const partnerAvailabilityRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'getMyAvailability',
      summary: "The chef's own month, shown as if live (C10)",
      ...guarded,
      request: { query: MonthQuery },
      responses: { 200: month, 401: problem('Not signed in'), 403: problem('Not a chef account') },
    }),
    async (c) =>
      c.json(
        await chefMonth(c.get('db'), c.get('chefId')!, c.req.valid('query').month, Date.now(), {
          asLive: true,
        }),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/',
      operationId: 'setDayAvailability',
      summary: 'Switch a day off or back on, up to 90 days ahead (C10)',
      ...guarded,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: SetDayAvailabilityBody } },
        },
      },
      responses: {
        200: month,
        400: problem('Past, or more than 90 days ahead'),
        401: problem('Not signed in'),
        403: problem('Not a chef account'),
        409: problem('A booking or checkout holds that day (SLOT_TAKEN)'),
      },
    }),
    async (c) => {
      const { date, open } = c.req.valid('json');
      return c.json(await setDay(c.get('db'), c.get('chefId')!, date, open), 200);
    },
  );
