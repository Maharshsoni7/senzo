import { createRoute } from '@hono/zod-openapi';
import { PartnerMe, Problem } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import { getPartnerMe } from './service';

const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});

export const partnerProfileRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/me',
    operationId: 'getPartnerMe',
    summary: "The signed-in chef's name, look and stats (C04, C16)",
    tags: ['partner'],
    security: [{ bearer: [] }],
    middleware: [requireAuth, requireChef],
    responses: {
      200: {
        description: 'Chef',
        content: { 'application/json': { schema: PartnerMe } },
      },
      401: problem('Not signed in'),
      403: problem('Not a chef account'),
    },
  }),
  async (c) => c.json(await getPartnerMe(c.get('db'), c.get('chefId')!), 200),
);
