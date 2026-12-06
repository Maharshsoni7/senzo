import {
  addDish,
  deleteDish,
  getOnboarding,
  goLive,
  saveCookingDays,
  savePrice,
  saveProfile,
  updateDish,
} from '@senzo/api-client';
import type { DishBody, SaveProfileBody } from '@senzo/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const KEY = ['onboarding'];

export const useOnboarding = () => useQuery({ queryKey: KEY, queryFn: getOnboarding });

function useStep<V, R>(run: (vars: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: KEY });
      void client.invalidateQueries({ queryKey: ['partner-me'] });
    },
  });
}

export const useSaveProfile = () => useStep((body: SaveProfileBody) => saveProfile(body));
export const useAddDish = () => useStep((body: DishBody) => addDish(body));
export const useUpdateDish = () =>
  useStep(({ id, body }: { id: string; body: DishBody }) => updateDish(id, body));
export const useDeleteDish = () => useStep((id: string) => deleteDish(id));
export const useSavePrice = () =>
  useStep((pricePerGuestPaise: number) => savePrice({ pricePerGuestPaise }));
export const useSaveDays = () => useStep((weekdays: number[]) => saveCookingDays({ weekdays }));
export const useGoLive = () => useStep(() => goLive());
