import { createRoute } from '@hono/zod-openapi';
import { DeleteAccountBody, DeletionCheck, PartnerMe, PauseBody, Problem } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import { getPartnerMe } from '../partner-profile/service';
import { deleteAccount, deletionCheck, pause, resume } from './service';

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
const guarded = {
  tags: ['partner'],
  security: [{ bearer: [] }],
  middleware: [requireAuth, requireChef],
};
const common = { 401: problem('Not signed in'), 403: problem('Not a chef account') };

export const partnerAccountRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/pause',
      operationId: 'pauseProfile',
      summary: 'Take a break: hidden from guests; accepted jobs stay (C19)',
      ...guarded,
      request: body(PauseBody),
      responses: {
        200: json('The chef after the change', PartnerMe),
        409: problem('Profile not live'),
        ...common,
      },
    }),
    async (c) => {
      await pause(c.get('db'), c.get('chefId')!, c.req.valid('json').duration);
      return c.json(await getPartnerMe(c.get('db'), c.get('chefId')!), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/resume',
      operationId: 'resumeProfile',
      summary: 'End a break and show the profile again (C19)',
      ...guarded,
      responses: {
        200: json('The chef after the change', PartnerMe),
        409: problem('Not paused'),
        ...common,
      },
    }),
    async (c) => {
      await resume(c.get('db'), c.get('chefId')!);
      return c.json(await getPartnerMe(c.get('db'), c.get('chefId')!), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/account/deletion',
      operationId: 'getDeletionCheck',
      summary: 'What still blocks deleting the account (C19)',
      ...guarded,
      responses: { 200: json('Blockers', DeletionCheck), ...common },
    }),
    async (c) => c.json(await deletionCheck(c.get('db'), c.get('chefId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/account',
      operationId: 'deletePartnerAccount',
      summary: 'Delete the chef account; needs "DELETE" and no open jobs or payouts (C19)',
      ...guarded,
      request: body(DeleteAccountBody),
      responses: {
        204: { description: 'Deleted; every session is signed out' },
        400: problem('Not confirmed'),
        409: problem('Upcoming jobs or a pending payout'),
        ...common,
      },
    }),
    async (c) => {
      await deleteAccount(c.get('db'), c.env, c.get('userId')!, c.get('chefId')!);
      return c.body(null, 204);
    },
  );
