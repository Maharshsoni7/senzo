import { createRoute, z } from '@hono/zod-openapi';
import { MenuBody, PartnerMenu, PartnerMenuList, Problem } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { requireChef } from '../../middleware/chef';
import { createMenu, listMenus, updateMenu } from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const body = {
  body: { required: true, content: { 'application/json': { schema: MenuBody } } },
};
const guarded = {
  tags: ['partner'],
  security: [{ bearer: [] }],
  middleware: [requireAuth, requireChef],
};
const common = { 401: problem('Not signed in'), 403: problem('Not a chef account') };
const invalid = problem('Bad bands, a dish that isn’t yours, or a missing Jain dish');

export const partnerMenuRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'listMyMenus',
      summary: "The chef's set menus, live and hidden (C20)",
      ...guarded,
      responses: { 200: json('Menus', PartnerMenuList), ...common },
    }),
    async (c) => c.json(await listMenus(c.get('db'), c.get('chefId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/',
      operationId: 'createMenu',
      summary: 'Create a set menu (C20)',
      ...guarded,
      request: body,
      responses: { 201: json('The new menu', PartnerMenu), 400: invalid, ...common },
    }),
    async (c) => c.json(await createMenu(c.get('db'), c.get('chefId')!, c.req.valid('json')), 201),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/{menuId}',
      operationId: 'updateMenu',
      summary: 'Save the whole menu; existing ids are kept so guest picks still match (C20)',
      ...guarded,
      request: { params: z.object({ menuId: z.string().min(1) }), ...body },
      responses: {
        200: json('The saved menu', PartnerMenu),
        400: invalid,
        404: problem("No such menu, or it isn't this chef's"),
        ...common,
      },
    }),
    async (c) =>
      c.json(
        await updateMenu(
          c.get('db'),
          c.get('chefId')!,
          c.req.valid('param').menuId,
          c.req.valid('json'),
        ),
        200,
      ),
  );
