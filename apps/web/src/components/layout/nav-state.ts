import type { NavItem } from './sidebar-nav-items';

export interface NavSection {
  readonly title?: string;
  readonly items: readonly NavItem[];
}

/** O que as três apresentações do menu (gaveta, ícones e completa) recebem. */
export interface NavPresentationProps {
  readonly sections: readonly NavSection[];
  readonly pathname: string;
  readonly pendingHref: string | null;
  readonly onLinkClick: (href: string) => void;
}

export function matchesHref(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/');
}

/**
 * Entre os filhos que casam com a rota atual, vence o href mais longo — assim
 * `/documents/upload` acende só "Protocolar", e não também "Inventário" (`/documents`).
 */
export function findActiveChildHref(
  children: readonly NavItem[] | undefined,
  pathname: string,
): string | null {
  return (
    children?.reduce<string | null>((longest, child) => {
      if (child.href == null || !matchesHref(pathname, child.href)) return longest;
      return longest == null || child.href.length > longest.length ? child.href : longest;
    }, null) ?? null
  );
}
