import type { ReactNode } from 'react';
import Link from 'next/link';
import type { NavLinkItem } from './nav-state';

interface NavLinkProps {
  readonly item: NavLinkItem;
  readonly isCurrent: boolean;
  readonly onClick: () => void;
  readonly className: string;
  /** Link só com ícone: o nome do item vira nome acessível. */
  readonly iconOnly?: boolean;
  readonly children: ReactNode;
}

/** Nome do item para quem não vê o ícone de link externo. */
export function navItemName({ label, opensNewTab }: NavLinkItem): string {
  return opensNewTab ? `${label} (abre em nova aba)` : label;
}

/** Link do menu, nas três apresentações: marca a página atual e abre em nova aba quando pedido. */
export function NavLink({ item, isCurrent, onClick, className, iconOnly, children }: NavLinkProps) {
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={isCurrent ? 'page' : undefined}
      aria-label={iconOnly || item.opensNewTab ? navItemName(item) : undefined}
      {...(item.opensNewTab && { target: '_blank', rel: 'noopener' })}
      className={className}
    >
      {children}
    </Link>
  );
}
