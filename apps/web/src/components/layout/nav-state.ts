import { MODO_USO, type PermissaoDoDepartamento } from '@ged/types';
import type { NavItem } from './sidebar-nav-items';

export type NavLinkItem = NavItem & { readonly href: string };

export interface NavSection {
  readonly title?: string;
  readonly items: readonly NavItem[];
}

/** O que as três apresentações do menu (gaveta, ícones e completa) recebem. */
export interface NavPresentationProps {
  readonly sections: readonly NavSection[];
  /** Item da página atual (ver `findActiveHref`). */
  readonly activeHref: string | null;
  readonly pendingHref: string | null;
  readonly onItemClick: (item: NavLinkItem) => void;
}

/** O que se sabe de quem está usando, para decidir os itens que a pessoa pode abrir. */
export interface NavAccess {
  readonly podeAbrir: (href: string) => boolean;
  readonly temNoDepartamento: (codigo: PermissaoDoDepartamento) => boolean;
  readonly permite: (modos: NavItem['requiredModo']) => boolean;
}

/** Só os itens que a pessoa pode abrir, com o nome do modo em uso; um grupo sem página própria some quando fica vazio. */
export function filterNavItems(items: readonly NavItem[], access: NavAccess): NavItem[] {
  return items.flatMap((item) => {
    const isVisible =
      (item.href == null || access.podeAbrir(item.href)) &&
      (item.requiredPermission == null || [item.requiredPermission].flat().some(access.temNoDepartamento)) &&
      access.permite(item.requiredModo);
    if (!isVisible) return [];
    if (item.noRed && access.permite(MODO_USO.RED)) return [{ ...item, ...item.noRed }];
    if (!item.children) return [item];
    const children = filterNavItems(item.children, access);
    return item.href == null && children.length === 0 ? [] : [{ ...item, children }];
  });
}

export function hasHref(item: NavItem): item is NavLinkItem {
  return item.href != null;
}

function matchLength({ href, children }: NavLinkItem, pathname: string): number {
  // A página de um grupo acende só nela mesma; as de baixo são dos filhos.
  if (children) return pathname === href ? href.length : 0;
  return pathname === href || pathname.startsWith(`${href}/`) ? href.length : 0;
}

/**
 * O item da página atual. Vence o endereço mais longo entre todos os do menu: em
 * `/documents/upload` acende só "Protocolo", e não também "Acervo" (`/documents`).
 */
export function findActiveHref(sections: readonly NavSection[], pathname: string): string | null {
  const links = sections
    .flatMap(({ items }) => items.flatMap((item) => [item, ...(item.children ?? [])]))
    .filter(hasHref);
  const best = links.reduce<{ href: string | null; length: number }>(
    (longest, item) => {
      const length = matchLength(item, pathname);
      return length > longest.length ? { href: item.href, length } : longest;
    },
    { href: null, length: 0 },
  );
  return best.href;
}
