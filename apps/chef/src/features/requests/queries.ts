import {
  getPartnerMenuRequest,
  getProposalEarnings,
  listPartnerMenuRequests,
  sendProposal,
} from '@senzo/api-client';
import type { ProposalBody } from '@senzo/schemas';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const LIST = ['partner-menu-requests'];

export const usePartnerRequests = () =>
  useQuery({ queryKey: LIST, queryFn: listPartnerMenuRequests, refetchInterval: 60_000 });

export const usePartnerRequest = (id: string) =>
  useQuery({ queryKey: ['partner-menu-request', id], queryFn: () => getPartnerMenuRequest(id) });

/** Server-side earnings for a price; the previous answer stays while the next loads. */
export const useProposalEarnings = (id: string, pricePerGuestPaise: number) =>
  useQuery({
    queryKey: ['proposal-earnings', id, pricePerGuestPaise],
    queryFn: () => getProposalEarnings(id, { pricePerGuestPaise }),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });

export function useSendProposal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ProposalBody) => sendProposal(id, body),
    onSuccess: (request) => {
      client.setQueryData(['partner-menu-request', id], request);
      void client.invalidateQueries({ queryKey: LIST });
    },
  });
}
