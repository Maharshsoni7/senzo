import {
  cancelMyBooking,
  getCancellationQuote,
  getMyBooking,
  raiseSos,
  reportProblem,
  listMyBookings,
  rescheduleMyBooking,
  reviewChef,
} from '@senzo/api-client';
import type { BookingScope, ReportBody } from '@senzo/schemas';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isLive, stageOf } from './stage';

// Until /ws/bookings/:id exists.
const POLL_MS = 30_000;

export const useMyBookings = (scope: BookingScope) =>
  useInfiniteQuery({
    queryKey: ['bookings', scope],
    queryFn: ({ pageParam }) =>
      listMyBookings({ scope, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: scope === 'upcoming' ? POLL_MS : false,
  });

export const useBooking = (id: string) =>
  useQuery({
    queryKey: ['booking', id],
    queryFn: () => getMyBooking(id),
    refetchInterval: (q) => (q.state.data && isLive(stageOf(q.state.data)) ? POLL_MS : false),
  });

export function useReviewChef(bookingId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { stars: number; text?: string }) => reviewChef(bookingId, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['booking', bookingId] });
      void client.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export const useCancellationQuote = (id: string) =>
  useQuery({
    queryKey: ['booking', id, 'cancellation-quote'],
    queryFn: () => getCancellationQuote(id),
    // The refund window can change while the screen is open.
    refetchInterval: 60_000,
  });

/** One key per screen visit: a retry after a lost response replays instead of failing. */
export function useCancelBooking(id: string, idempotencyKey: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string) =>
      cancelMyBooking(id, reason ? { reason } : {}, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    onSuccess: ({ booking }) => {
      client.setQueryData(['booking', id], booking);
      void client.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useRescheduleBooking(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (to: { date: string; slot: 'lunch' | 'dinner' | 'late' }) =>
      rescheduleMyBooking(id, to),
    onSuccess: (booking) => client.setQueryData(['booking', id], booking),
  });
}

export function useReportProblem(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ReportBody) => reportProblem(id, body),
    onSuccess: ({ booking }) => {
      client.setQueryData(['booking', id], booking);
      void client.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export const useSos = (id: string) =>
  useMutation({ mutationFn: (at: { lat?: number; lng?: number }) => raiseSos(id, at) });
