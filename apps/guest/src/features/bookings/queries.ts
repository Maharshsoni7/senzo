import { getMyBooking, listMyBookings, reviewChef } from '@senzo/api-client';
import type { BookingScope } from '@senzo/schemas';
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
