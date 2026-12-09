import { createMenuRequest, getMyMenuRequest, listMyMenuRequests } from '@senzo/api-client';
import type { CreateMenuRequestBody } from '@senzo/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// Chefs reply within hours; push will replace polling.
const POLL_MS = 60_000;

export const useMyMenuRequests = () =>
  useQuery({ queryKey: ['menu-requests'], queryFn: listMyMenuRequests });

export const useMenuRequest = (id: string) =>
  useQuery({
    queryKey: ['menu-request', id],
    queryFn: () => getMyMenuRequest(id),
    refetchInterval: (q) => (q.state.data?.status === 'open' ? POLL_MS : false),
  });

export function useCreateMenuRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMenuRequestBody) => createMenuRequest(body),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['menu-requests'] }),
  });
}
