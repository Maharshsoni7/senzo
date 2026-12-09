import { listMessages, openThread, sendMessage } from '@senzo/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

// Until the Durable Object socket: refetch the latest page while the chat is open.
const POLL_MS = 5_000;

export const useMessages = (threadId: string) =>
  useQuery({
    queryKey: ['chat', threadId],
    queryFn: () => listMessages(threadId),
    refetchInterval: POLL_MS,
  });

export function useSendMessage(threadId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => sendMessage(threadId, { body }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['chat', threadId] }),
  });
}

/** Opens (or reopens) the chat for a booking or proposal and goes to it. */
export const useOpenChat = () =>
  useMutation({
    mutationFn: (subject: { bookingId: string } | { proposalId: string }) => openThread(subject),
    onSuccess: ({ id }) => router.push({ pathname: '/chat/[threadId]', params: { threadId: id } }),
  });
