import {
  acceptBooking,
  declineBooking,
  finishJob,
  getPartnerBooking,
  getMyAvailability,
  getPartnerMe,
  listPartnerBookings,
  logAtDoor,
  markGuestNoShow,
  acceptReschedule,
  declineReschedule,
  markJobDone,
  markOnMyWay,
  rateGuest,
  setDayAvailability,
  startJob,
  type ChefMonthAvailability,
  type PartnerBookingDetail,
} from '@senzo/api-client';
import type { PartnerBookingScope, PartnerJobOutcome, RateGuestBody } from '@senzo/schemas';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// Until a partner socket exists; requests expire in 2 h, so the home list stays fresh.
const POLL_MS = 30_000;

export const usePartnerBookings = (scope: PartnerBookingScope) =>
  useQuery({
    queryKey: ['partner-bookings', scope],
    queryFn: () => listPartnerBookings({ scope, limit: 50 }),
    refetchInterval: scope === 'past' ? false : POLL_MS,
  });

export const usePastJobs = (outcome?: PartnerJobOutcome) =>
  useInfiniteQuery({
    queryKey: ['partner-bookings', 'past', outcome ?? 'all'],
    queryFn: ({ pageParam }) =>
      listPartnerBookings({ scope: 'past', outcome, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const usePartnerMe = () => useQuery({ queryKey: ['partner-me'], queryFn: getPartnerMe });

export const usePartnerBooking = (id: string) =>
  useQuery({
    queryKey: ['partner-booking', id],
    queryFn: () => getPartnerBooking(id),
  });

/**
 * Every action returns the updated booking, which replaces the cached one. TanStack pauses
 * mutations while offline and sends them when the connection is back.
 */
function useJobAction<V>(id: string, run: (vars: V) => Promise<PartnerBookingDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (booking) => {
      client.setQueryData(['partner-booking', id], booking);
      void client.invalidateQueries({ queryKey: ['partner-bookings'] });
    },
  });
}

export const useAccept = (id: string) =>
  useJobAction(id, () => acceptBooking(id, { allergiesAck: true }));
export const useDecline = (id: string) => useJobAction(id, () => declineBooking(id, {}));
export const useOnMyWay = (id: string) =>
  useJobAction(id, (etaMinutes: 15 | 30 | 45) => markOnMyWay(id, { etaMinutes }));
export const useStart = (id: string) =>
  useJobAction(id, (body: { otp: string; lat: number; lng: number }) => startJob(id, body));
export const useMarkDone = (id: string) => useJobAction(id, () => markJobDone(id));
export const useFinish = (id: string) => useJobAction(id, (otp: string) => finishJob(id, { otp }));
export const useAtDoor = (id: string) =>
  useJobAction(id, (at: { lat: number; lng: number }) => logAtDoor(id, at));
export const useNoShow = (id: string) => useJobAction(id, () => markGuestNoShow(id));
export const useAnswerReschedule = (id: string) =>
  useJobAction(id, (accept: boolean) => (accept ? acceptReschedule(id) : declineReschedule(id)));

export const useMyAvailability = (month: string) =>
  useQuery({
    queryKey: ['my-availability', month],
    queryFn: () => getMyAvailability({ month }),
  });

/** Shows the change at once and rolls back if the server refuses (e.g. a booking that day). */
export function useSetDay(month: string) {
  const client = useQueryClient();
  const key = ['my-availability', month];
  return useMutation({
    mutationFn: (body: { date: string; open: boolean }) => setDayAvailability(body),
    onMutate: async ({ date, open }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<ChefMonthAvailability>(key);
      if (before) {
        client.setQueryData<ChefMonthAvailability>(key, {
          ...before,
          days: before.days.map((d) => (d.date === date ? { ...d, open } : d)),
        });
      }
      return { before };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.before) client.setQueryData(key, ctx.before);
    },
    onSuccess: (month) => client.setQueryData(key, month),
  });
}

export function useRateGuest(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: RateGuestBody) => rateGuest(id, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['partner-booking', id] });
      void client.invalidateQueries({ queryKey: ['partner-bookings'] });
    },
  });
}
