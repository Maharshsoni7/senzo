import { createRoute, z } from '@hono/zod-openapi';
import {
  MessageList,
  MessageListQuery,
  OpenThreadBody,
  Problem,
  SendMessageBody,
  SendMessageResult,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { listMessages, openThread, sendMessage } from './service';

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
const params = z.object({ threadId: z.string().min(1) });
const guarded = { tags: ['chat'], security: [{ bearer: [] }], middleware: [requireAuth] };
const notFound = problem("No such chat, or you aren't in it");

export const chatRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/',
      operationId: 'openThread',
      summary: 'Open (or reopen) the chat for a booking or a menu proposal (G15)',
      ...guarded,
      request: body(OpenThreadBody),
      responses: {
        200: json('The thread id', z.object({ id: z.string() })),
        400: problem('Send bookingId or proposalId'),
        401: problem('Not signed in'),
        404: problem('Not your booking or proposal'),
        409: problem('The chef has not accepted the booking yet'),
      },
    }),
    async (c) => c.json(await openThread(c.get('db'), c.get('userId')!, c.req.valid('json')), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/{threadId}/messages',
      operationId: 'listMessages',
      summary: 'Latest messages, or only newer ones with `after` (G15)',
      ...guarded,
      request: { params, query: MessageListQuery },
      responses: {
        200: json('Messages', MessageList),
        401: problem('Not signed in'),
        404: notFound,
      },
    }),
    async (c) =>
      c.json(
        await listMessages(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('param').threadId,
          c.req.valid('query').after,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/{threadId}/messages',
      operationId: 'sendMessage',
      summary:
        'Send a text; phone numbers are masked, UPI and cash talk come back as warnings (G15)',
      ...guarded,
      request: { params, ...body(SendMessageBody) },
      responses: {
        201: json('The saved message', SendMessageResult),
        400: problem('Empty or too long'),
        401: problem('Not signed in'),
        404: notFound,
        409: problem('The chat has closed'),
      },
    }),
    async (c) =>
      c.json(
        await sendMessage(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('param').threadId,
          c.req.valid('json').body,
        ),
        201,
      ),
  );
