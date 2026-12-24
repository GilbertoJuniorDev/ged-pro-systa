'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NavIcon } from './nav-icon';
import { NavLink } from './nav-link';
import { hasHref, type NavLinkItem, type NavPresentationProps } from './nav-state';
import type { NavItem } from './sidebar-nav-items';
import { navItemClass, SIDEBAR_FOCUS } from './sidebar-styles';

interface SidebarAccordionProps extends Omit<NavPresentationProps, 'sections'> {
  readonly item: NavItem;
}

/** Item do menu com texto; com filhos, expande e recolhe. */
export function SidebarAccordion({ item, activeHref, pendingHref, onItemClick }: SidebarAccordionProps) {
  const isParentCurrent = item.href != null && item.href === activeHref;
  const isGroupActive =
    isParentCurrent ||
    (item.children ?? []).some(({ href }) => href != null && href === activeHref);
  const [isOpen, setIsOpen] = useState(isGroupActive);

  useEffect(() => {
    if (isGroupActive) setIsOpen(true);
  }, [isGroupActive]);

  function renderLink(target: NavLinkItem, isChild = false) {
    const isCurrent = target.href === activeHref;
    return (
      <NavLink
        item={target}
        isCurrent={isCurrent}
        onClick={() => onItemClick(target)}
        className={navItemClass(
          isCurrent,
          isChild ? 'gap-2.5 py-2 pl-9 pr-3 text-sm' : 'min-w-0 flex-1 gap-3 px-3 py-2.5 text-[0.9375rem]',
        )}
      >
        <NavIcon
          paths={target.iconPaths}
          size={isChild ? 'sm' : 'md'}
          isActive={isCurrent || (!isChild && isGroupActive)}
          isPending={pendingHref === target.href}
        />
        <span className="min-w-0">{target.label}</span>
        {target.opensNewTab && <ExternalLink className="ml-auto size-4 shrink-0" aria-hidden="true" />}
      </NavLink>
    );
  }

  const { children } = item;
  if (!children || children.length === 0) return hasHref(item) ? renderLink(item) : null;

  const toggleProps = {
    type: 'button',
    onClick: () => setIsOpen((prev) => !prev),
    'aria-expanded': isOpen,
    'aria-label': isOpen ? `Recolher ${item.label}` : `Expandir ${item.label}`,
  } as const;
  const chevron = (
    <ChevronDown
      className={cn('size-4 shrink-0 transition-transform duration-(--motion-base)', isOpen && 'rotate-180')}
      aria-hidden="true"
    />
  );

  return (
    <div>
      {!hasHref(item) ? (
        // Cabeçalho de grupo: não navega, só expande.
        <button
          {...toggleProps}
          className={navItemClass(
            false,
            cn('w-full cursor-pointer gap-3 px-3 py-2.5 text-[0.9375rem]', isGroupActive && 'font-semibold text-sidebar-foreground'),
          )}
        >
          <NavIcon paths={item.iconPaths} isActive={isGroupActive} />
          <span className="min-w-0 flex-1 text-left">{item.label}</span>
          {chevron}
        </button>
      ) : (
        <div className="flex items-center gap-1">
          {renderLink(item)}
          <button
            {...toggleProps}
            className={cn(
              'flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control text-sidebar-muted-foreground transition-colors duration-(--motion-fast) hover:bg-sidebar-accent hover:text-sidebar-foreground',
              SIDEBAR_FOCUS,
            )}
          >
            {chevron}
          </button>
        </div>
      )}

      <div hidden={!isOpen}>
        <ul className="mt-1 animate-fade-in space-y-0.5 pb-1">
          {children.filter(hasHref).map((child) => (
            <li key={child.href}>{renderLink(child, true)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
