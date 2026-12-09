import { createRoute, z } from '@hono/zod-openapi';
import {
  CreateMenuRequestBody,
  MenuRequest,
  MenuRequestCreated,
  MenuRequestList,
  PartnerMenuRequest,
  PartnerMenuRequestList,
  Problem,
  ProposalBody,
  ProposalEarnings,
  ProposalEarningsQuery,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import * as requests from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const params = z.object({ requestId: z.string().min(1) });
const notFound = problem("No such request, or it isn't yours");
const guest = { tags: ['requests'], security: [{ bearer: [] }], middleware: [requireAuth] };
const chef = {
  tags: ['partner'],
  security: [{ bearer: [] }],
  middleware: [requireAuth, requireChef],
};
const chefCommon = { 401: problem('Not signed in'), 403: problem('Not a chef account') };

export const menuRequestRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/',
      operationId: 'createMenuRequest',
      summary: 'Ask matching chefs for menus; address and number stay hidden (G23)',
      ...guest,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: CreateMenuRequestBody } },
        },
      },
      responses: {
        201: json('The request and how many chefs were invited', MenuRequestCreated),
        400: problem('Bad body, not your address, or a date too soon'),
        401: problem('Not signed in'),
      },
    }),
    async (c) =>
      c.json(
        await requests.createMenuRequest(c.get('db'), c.get('userId')!, c.req.valid('json')),
        201,
      ),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'listMyMenuRequests',
      summary: "The guest's menu requests, newest first (G23)",
      ...guest,
      responses: { 200: json('Requests', MenuRequestList), 401: problem('Not signed in') },
    }),
    async (c) => c.json(await requests.listMenuRequests(c.get('db'), c.get('userId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{requestId}',
      operationId: 'getMyMenuRequest',
      summary: 'A request with up to 3 chef menus and their 24 h price holds (G24)',
      ...guest,
      request: { params },
      responses: {
        200: json('The request and its menus', MenuRequest),
        401: problem('Not signed in'),
        404: notFound,
      },
    }),
    async (c) =>
      c.json(
        await requests.getMenuRequest(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('param').requestId,
        ),
        200,
      ),
  );

export const partnerMenuRequestRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'listPartnerMenuRequests',
      summary: 'Menu requests this chef was invited to (C21)',
      ...chef,
      responses: { 200: json('Requests', PartnerMenuRequestList), ...chefCommon },
    }),
    async (c) => c.json(await requests.listPartnerRequests(c.get('db'), c.get('chefId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{requestId}',
      operationId: 'getPartnerMenuRequest',
      summary: 'One request; marks it seen (C21)',
      ...chef,
      request: { params },
      responses: { 200: json('The request', PartnerMenuRequest), 404: notFound, ...chefCommon },
    }),
    async (c) =>
      c.json(
        await requests.getPartnerRequest(
          c.get('db'),
          c.get('chefId')!,
          c.req.valid('param').requestId,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{requestId}/earnings',
      operationId: 'getProposalEarnings',
      summary: 'Gross, fee and what the chef earns at a price per guest (C21)',
      ...chef,
      request: { params, query: ProposalEarningsQuery },
      responses: { 200: json('Earnings', ProposalEarnings), 404: notFound, ...chefCommon },
    }),
    async (c) =>
      c.json(
        await requests.proposalEarnings(
          c.get('db'),
          c.get('chefId')!,
          c.req.valid('param').requestId,
          c.req.valid('query').pricePerGuestPaise,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/{requestId}/proposals',
      operationId: 'sendProposal',
      summary: 'Send a menu and price; held for 24 h, max 3 per request (C21)',
      ...chef,
      request: {
        params,
        body: { required: true, content: { 'application/json': { schema: ProposalBody } } },
      },
      responses: {
        201: json('The request with your menu', PartnerMenuRequest),
        400: problem('Bad body or a dish that isn’t yours'),
        404: notFound,
        409: problem('Already sent, 3 menus in, or the reply window closed (STATE_CONFLICT)'),
        ...chefCommon,
      },
    }),
    async (c) =>
      c.json(
        await requests.sendProposal(
          c.get('db'),
          c.get('chefId')!,
          c.req.valid('param').requestId,
          c.req.valid('json'),
        ),
        201,
      ),
  );
