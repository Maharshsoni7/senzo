import {
  deletePartnerAccount,
  getDeletionCheck,
  pauseProfile,
  resumeProfile,
} from '@senzo/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { signOut } from '../../lib/session';

function useMeChange<V>(run: (vars: V) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (me) => client.setQueryData(['partner-me'], me),
  });
}

export const usePause = () =>
  useMeChange((duration: '1w' | '2w' | 'until_resumed') => pauseProfile({ duration }));
export const useResume = () => useMeChange(() => resumeProfile());

export const useDeletionCheck = () =>
  useQuery({ queryKey: ['deletion-check'], queryFn: getDeletionCheck });

/** The server has already revoked every session; this clears the phone's copy. */
export const useDeleteAccount = () =>
  useMutation({
    mutationFn: () => deletePartnerAccount({ confirm: 'DELETE' }),
    onSuccess: () => signOut(),
  });
