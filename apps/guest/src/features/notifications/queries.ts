import { listMyNotifications, markNotificationsRead } from '@senzo/api-client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// The cron writes notifications once a minute; push will replace polling.
const POLL_MS = 60_000;

export const useNotifications = () =>
  useInfiniteQuery({
    queryKey: ['notifications', 'list'],
    queryFn: ({ pageParam }) =>
      listMyNotifications({ limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const useUnreadCount = () =>
  useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await listMyNotifications({ limit: 1 })).unread,
    refetchInterval: POLL_MS,
  });

/** No ids marks everything read. */
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => markNotificationsRead(ids ? { ids } : {}),
    onSuccess: ({ unread }) => {
      client.setQueryData(['notifications', 'unread'], unread);
      void client.invalidateQueries({ queryKey: ['notifications', 'list'] });
    },
  });
}
