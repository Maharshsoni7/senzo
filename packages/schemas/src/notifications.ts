import { z } from 'zod';

export const NotificationListQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type NotificationListQuery = z.infer<typeof NotificationListQuery>;

export const Notification = z
  .object({
    id: z.string(),
    /** Outbox event type, e.g. `booking.confirmed`; the app picks the icon from it. */
    event: z.string(),
    title: z.string(),
    body: z.string(),
    /** App route, e.g. `/booking/<id>`. */
    deepLink: z.string().nullable(),
    createdAt: z.iso.datetime(),
    read: z.boolean(),
  })
  .meta({ id: 'Notification' });
export type Notification = z.infer<typeof Notification>;

export const NotificationList = z
  .object({
    items: z.array(Notification),
    nextCursor: z.string().nullable(),
    unread: z.number().int(),
  })
  .meta({ id: 'NotificationList' });
export type NotificationList = z.infer<typeof NotificationList>;

/** No ids marks everything read. */
export const MarkNotificationsReadBody = z
  .object({ ids: z.array(z.string()).max(50).optional() })
  .meta({ id: 'MarkNotificationsReadBody' });

export const UnreadCount = z.object({ unread: z.number().int() }).meta({ id: 'UnreadCount' });
