import type { Actor, Slot } from '@senzo/schemas';
import { slotStartsAt } from '../../lib/time';

export type BookingContext = {
  id: string;
  code: string;
  date: string;
  slot: Slot;
  chefName: string;
  guestName: string;
  etaMinutes: number | null;
  cancelledBy: Actor | null;
};

export type Message = { to: 'guest' | 'chef'; title: string; body: string; deepLink: string };

const when = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const first = (name: string) => name.split(' ')[0]!;

/**
 * English only until server-side copy follows `users.lang`. Never put codes in the text:
 * the start and finish codes stay in the app.
 */
export function messagesFor(
  event: string,
  b: BookingContext,
  extra: { reminder?: string; date?: string; slot?: Slot } = {},
): Message[] {
  const chef = first(b.chefName);
  const at = when.format(slotStartsAt(b.date, b.slot));
  const booking = `/booking/${b.id}`;
  const job = `/job/${b.id}/on-my-way`;
  const request = `/request/${b.id}`;
  switch (event) {
    case 'booking.requested':
      return [
        {
          to: 'chef',
          title: 'New booking request',
          body: `${b.guestName} · ${at}`,
          deepLink: request,
        },
      ];
    case 'booking.confirmed':
      return [
        {
          to: 'guest',
          title: 'Booking confirmed',
          body: `${chef} will cook for you on ${at}`,
          deepLink: booking,
        },
      ];
    case 'booking.declined':
      return [
        {
          to: 'guest',
          title: `${chef} can't make it`,
          body: 'Your full refund is on its way',
          deepLink: booking,
        },
      ];
    case 'booking.cancelled':
      return b.cancelledBy === 'guest'
        ? [
            {
              to: 'chef',
              title: 'Booking cancelled',
              body: `${b.guestName} cancelled ${b.code} (${at})`,
              deepLink: request,
            },
          ]
        : [
            {
              to: 'guest',
              title: 'Booking cancelled',
              body: `${b.code} on ${at} won't go ahead. We'll refund you.`,
              deepLink: booking,
            },
          ];
    case 'booking.on_the_way':
      return [
        {
          to: 'guest',
          title: `${chef} is on the way`,
          body: b.etaMinutes
            ? `Arriving in about ${b.etaMinutes} min`
            : 'Keep your start code ready',
          deepLink: booking,
        },
      ];
    case 'booking.done':
      return [
        {
          to: 'guest',
          title: 'Your finish code is ready',
          body: `Share it with ${chef} when you're happy`,
          deepLink: booking,
        },
      ];
    case 'booking.completed':
      return [
        {
          to: 'guest',
          title: `How was it with ${chef}?`,
          body: 'Rate your chef',
          deepLink: `${booking}/rate`,
        },
      ];
    case 'booking.no_show':
      return [
        {
          to: 'guest',
          title: 'Marked as no-show',
          body: `${chef} waited 30 min at your door. You can dispute this within 24 hours.`,
          deepLink: booking,
        },
      ];
    case 'booking.reminder': {
      const soon = extra.reminder === '2h' ? 'in 2 hours' : 'tomorrow';
      return [
        { to: 'guest', title: `${chef} is cooking for you ${soon}`, body: at, deepLink: booking },
        { to: 'chef', title: `Job ${soon}: ${b.guestName}`, body: at, deepLink: job },
      ];
    }
    case 'booking.disputed':
      return [
        {
          to: 'chef',
          title: `${b.guestName} reported a problem on ${b.code}`,
          body: 'Your payment is on hold until support decides. Support may call you.',
          deepLink: request,
        },
      ];
    case 'booking.reschedule_requested': {
      const to = extra.date && extra.slot ? when.format(slotStartsAt(extra.date, extra.slot)) : '';
      return [
        {
          to: 'chef',
          title: `${b.guestName} asks to move ${b.code}`,
          body: `From ${at} to ${to}. Answer within 2 hours.`,
          deepLink: job,
        },
      ];
    }
    case 'booking.rescheduled':
      return [
        { to: 'guest', title: `${chef} accepted your new time`, body: at, deepLink: booking },
      ];
    case 'booking.reschedule_declined':
      return [
        {
          to: 'guest',
          title: `${chef} can't do the new time`,
          body: `Your booking stays on ${at}`,
          deepLink: booking,
        },
      ];
    default:
      return [];
  }
}

export type RequestContext = {
  id: string;
  occasion: string;
  guests: number | null;
  date: string;
  slot: Slot;
};

/** Menu requests (G23, G24, C21); `chefName` is the chef who sent a proposal. */
export function requestMessagesFor(
  event: string,
  r: RequestContext,
  extra: { chefName?: string; replies?: number } = {},
): { to: 'guest' | 'invited'; title: string; body: string; deepLink: string }[] {
  const at = when.format(slotStartsAt(r.date, r.slot));
  switch (event) {
    case 'request.created':
      return [
        {
          to: 'invited',
          title: `New menu request: ${r.occasion} · ${r.guests ?? 0} guests`,
          body: `${at}. Reply within 6 hours.`,
          deepLink: `/menu-requests/${r.id}`,
        },
      ];
    case 'proposal.sent':
      return [
        {
          to: 'guest',
          title: `${first(extra.chefName ?? 'A chef')} sent you a menu`,
          body: `${extra.replies ?? 1} of 3 menus in. Prices are held for 24 hours.`,
          deepLink: `/plan/${r.id}`,
        },
      ];
    default:
      return [];
  }
}
