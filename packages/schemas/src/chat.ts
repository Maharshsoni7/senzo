import { z } from 'zod';

/** One of the two: a booking the chef accepted, or a menu proposal. */
export const OpenThreadBody = z
  .object({ bookingId: z.string().min(1).optional(), proposalId: z.string().min(1).optional() })
  .refine((b) => (b.bookingId === undefined) !== (b.proposalId === undefined), {
    message: 'Send bookingId or proposalId',
    path: ['bookingId'],
  })
  .meta({ id: 'OpenThreadBody' });
export type OpenThreadBody = z.infer<typeof OpenThreadBody>;

export const Thread = z
  .object({
    id: z.string(),
    subject: z.enum(['booking', 'proposal']),
    /** The other person: the chef's name for a guest, the guest's short name for a chef. */
    otherName: z.string(),
    title: z.string(),
    canSend: z.boolean(),
  })
  .meta({ id: 'Thread' });
export type Thread = z.infer<typeof Thread>;

export const ChatWarning = z.enum(['phone', 'upi', 'cash']);

export const ChatMessage = z
  .object({
    id: z.string(),
    mine: z.boolean(),
    kind: z.enum(['text', 'photo', 'menu_card', 'system']),
    body: z.string().nullable(),
    createdAt: z.iso.datetime(),
    read: z.boolean(),
  })
  .meta({ id: 'ChatMessage' });
export type ChatMessage = z.infer<typeof ChatMessage>;

export const MessageListQuery = z.object({
  /** Only messages newer than this id (polling). */
  after: z.string().optional(),
});

export const MessageList = z
  .object({ thread: Thread, items: z.array(ChatMessage) })
  .meta({ id: 'MessageList' });

export const SendMessageBody = z
  .object({ body: z.string().trim().min(1).max(1000) })
  .meta({ id: 'SendMessageBody' });

export const SendMessageResult = z
  .object({ message: ChatMessage, warnings: z.array(ChatWarning) })
  .meta({ id: 'SendMessageResult' });
