'use client';

import { useAuth } from '@/hooks/use-auth';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { podeAbrirRota } from '@/lib/route-access';
import { filterNavItems, type NavSection } from './nav-state';
import { SYSTEM_ITEMS, WORK_ITEMS } from './sidebar-nav-items';

/** O menu de quem está usando: só o que a pessoa pode abrir, na ordem da definição. */
export function useNavSections(): readonly NavSection[] {
  const { session } = useAuth();
  const { temNoDepartamento } = usePermissions();
  const { permite } = useModoUso();
  // Sem departamento nenhum, o Dashboard só levaria à seleção.
  const semDepartamento = session?.user?.temDepartamentos === false && !session.user.departamentoAtivo;
  const podeAbrir = (href: string) => !(href === '/' && semDepartamento) && podeAbrirRota(href, session?.user ?? {});
  const access = { podeAbrir, temNoDepartamento, permite };

  return [
    { items: filterNavItems(WORK_ITEMS, access) },
    { title: 'Sistema', items: filterNavItems(SYSTEM_ITEMS, access) },
  ];
}
