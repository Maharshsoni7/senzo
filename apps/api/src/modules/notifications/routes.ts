import { createRoute } from '@hono/zod-openapi';
import {
  MarkNotificationsReadBody,
  NotificationList,
  NotificationListQuery,
  Problem,
  UnreadCount,
} from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { listNotifications, markRead } from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const guarded = { tags: ['me'], security: [{ bearer: [] }], middleware: [requireAuth] };

export const notificationRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/',
      operationId: 'listMyNotifications',
      summary: 'In-app notifications, newest first, with the unread count (G20)',
      ...guarded,
      request: { query: NotificationListQuery },
      responses: {
        200: json('A page of notifications', NotificationList),
        400: problem('Bad cursor or limit'),
        401: problem('Not signed in'),
      },
    }),
    async (c) =>
      c.json(await listNotifications(c.get('db'), c.get('userId')!, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/read',
      operationId: 'markNotificationsRead',
      summary: 'Mark some notifications read, or all of them when no ids are sent (G20)',
      ...guarded,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: MarkNotificationsReadBody } },
        },
      },
      responses: {
        200: json('Unread count after the change', UnreadCount),
        400: problem('Bad body'),
        401: problem('Not signed in'),
      },
    }),
    async (c) =>
      c.json(await markRead(c.get('db'), c.get('userId')!, c.req.valid('json').ids), 200),
  );
