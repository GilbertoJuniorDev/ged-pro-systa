'use client';

import { useAuth } from '@/hooks/use-auth';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { filterNavItems, type NavSection } from './nav-state';
import { SYSTEM_ITEMS, WORK_ITEMS } from './sidebar-nav-items';

/** O menu de quem está usando: só o que a pessoa pode abrir, na ordem da definição. */
export function useNavSections(): readonly NavSection[] {
  const { user } = useAuth();
  const { hasModuleAccess, hasPermission } = usePermissions();
  const { permite } = useModoUso();
  const access = { role: user?.role, hasModuleAccess, hasPermission, permite };

  return [
    { items: filterNavItems(WORK_ITEMS, access) },
    { title: 'Sistema', items: filterNavItems(SYSTEM_ITEMS, access) },
  ];
}
