import {
  addAddress,
  deleteAddress,
  getMe,
  listAddresses,
  placeDetails,
  placeReverse,
  placesAutocomplete,
  saveFoodProfile,
} from '@senzo/api-client';
import type { AddAddressBody, FoodProfile } from '@senzo/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: getMe });
export const useAddresses = () => useQuery({ queryKey: ['addresses'], queryFn: listAddresses });

function useAccountChange<V, R>(run: (vars: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['addresses'] });
    },
  });
}

export const useSaveFoodProfile = () =>
  useAccountChange((body: FoodProfile) => saveFoodProfile(body));
export const useAddAddress = () => useAccountChange((body: AddAddressBody) => addAddress(body));
export const useDeleteAddress = () => useAccountChange((id: string) => deleteAddress(id));

/** Suggestions for 2+ characters; one Places session per screen keeps billing per search. */
export const usePlaceSearch = (q: string, session: string) =>
  useQuery({
    queryKey: ['places', q],
    queryFn: () => placesAutocomplete({ q, session }),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
  });

export const usePickPlace = () =>
  useMutation({
    mutationFn: (args: { placeId: string; session: string } | { lat: number; lng: number }) =>
      'placeId' in args
        ? placeDetails(args.placeId, { session: args.session })
        : placeReverse({ lat: args.lat, lng: args.lng }),
  });
