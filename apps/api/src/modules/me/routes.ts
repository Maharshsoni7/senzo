import { createRoute, z } from '@hono/zod-openapi';
import {
  AddAddressBody,
  AddressList,
  FoodProfile,
  Me,
  PlaceDetails,
  PlaceDetailsQuery,
  PlaceSuggestion,
  PlacesQuery,
  Problem,
  ReverseQuery,
  UpdateMeBody,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { placesClient } from '../../vendors/places';
import * as me from './service';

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

const guarded = { security: [{ bearer: [] }], middleware: [requireAuth] };
const unauth = { 401: problem('Not signed in') };

export const meRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'getMe',
      summary: 'Name, phone, wallet, address count and food profile (G14)',
      tags: ['me'],
      ...guarded,
      responses: { 200: json('Me', Me), ...unauth },
    }),
    async (c) => c.json(await me.getMe(c.get('db'), c.get('userId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/',
      operationId: 'updateMe',
      summary: 'Change name',
      tags: ['me'],
      ...guarded,
      request: body(UpdateMeBody),
      responses: { 200: json('Me', Me), ...unauth },
    }),
    async (c) =>
      c.json(await me.updateMe(c.get('db'), c.get('userId')!, c.req.valid('json').name), 200),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/food-profile',
      operationId: 'saveFoodProfile',
      summary: 'Allergies and food rules, shown to every chef booked (G14)',
      tags: ['me'],
      ...guarded,
      request: body(FoodProfile),
      responses: { 200: json('Saved', FoodProfile), ...unauth },
    }),
    async (c) =>
      c.json(await me.saveFoodProfile(c.get('db'), c.get('userId')!, c.req.valid('json')), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/addresses',
      operationId: 'listAddresses',
      summary: 'Saved addresses with flat and gate notes (owner only)',
      tags: ['me'],
      ...guarded,
      responses: { 200: json('Addresses', AddressList), ...unauth },
    }),
    async (c) => c.json(await me.listAddresses(c.get('db'), c.env, c.get('userId')!), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/addresses',
      operationId: 'addAddress',
      summary: 'Add an address from a place or a location (G18); must be in a live service area',
      tags: ['me'],
      ...guarded,
      request: body(AddAddressBody),
      responses: {
        201: json('All saved addresses', AddressList),
        ...unauth,
        422: problem('Outside every live area (OUTSIDE_SERVICE_AREA); detail names the place'),
      },
    }),
    async (c) =>
      c.json(await me.addAddress(c.get('db'), c.env, c.get('userId')!, c.req.valid('json')), 201),
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/addresses/{addressId}',
      operationId: 'deleteAddress',
      summary: 'Remove an address no open booking uses',
      tags: ['me'],
      ...guarded,
      request: { params: z.object({ addressId: z.string().min(1) }) },
      responses: {
        204: { description: 'Removed' },
        ...unauth,
        404: problem('No such address'),
        409: problem('An open booking uses it (STATE_CONFLICT)'),
      },
    }),
    async (c) => {
      await me.deleteAddress(c.get('db'), c.get('userId')!, c.req.valid('param').addressId);
      return c.body(null, 204);
    },
  );

// Google Places behind our API so the key never ships in the app.
export const placesRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/autocomplete',
      operationId: 'placesAutocomplete',
      summary: 'Up to 5 place suggestions (G18)',
      tags: ['places'],
      ...guarded,
      request: { query: PlacesQuery },
      responses: { 200: json('Suggestions', z.array(PlaceSuggestion)), ...unauth },
    }),
    async (c) => {
      const { q, session } = c.req.valid('query');
      return c.json(await placesClient(c.env).autocomplete(q, session), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/reverse',
      operationId: 'placeReverse',
      summary: 'Address at a location, for "use my current location" (G18)',
      tags: ['places'],
      ...guarded,
      request: { query: ReverseQuery },
      responses: { 200: json('Place', PlaceDetails), ...unauth },
    }),
    async (c) => {
      const { lat, lng } = c.req.valid('query');
      return c.json(await me.placeReverse(c.get('db'), c.env, lat, lng), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{placeId}',
      operationId: 'placeDetails',
      summary: 'Area, city, pincode and whether we cook there (G18)',
      tags: ['places'],
      ...guarded,
      request: { params: z.object({ placeId: z.string().min(1) }), query: PlaceDetailsQuery },
      responses: { 200: json('Place', PlaceDetails), ...unauth, 404: problem('No such place') },
    }),
    async (c) =>
      c.json(
        await me.placeDetails(
          c.get('db'),
          c.env,
          c.req.valid('param').placeId,
          c.req.valid('query').session,
        ),
        200,
      ),
  );
