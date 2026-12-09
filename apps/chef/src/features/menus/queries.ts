import { createMenu, listMyMenus, updateMenu, type PartnerMenu } from '@senzo/api-client';
import type { MenuBody } from '@senzo/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const KEY = ['partner-menus'];

export const useMyMenus = () => useQuery({ queryKey: KEY, queryFn: listMyMenus });

/** `id` null creates a menu. */
export function useSaveMenu(id: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: MenuBody): Promise<PartnerMenu> =>
      id ? updateMenu(id, body) : createMenu(body),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}
