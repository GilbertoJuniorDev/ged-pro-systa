'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Logo } from '@/components/branding/logo';
import { Tooltip } from '@/components/ui/tooltip';
import { usePopover } from '@/components/ui/use-popover';
import { cn } from '@/lib/utils';
import { NavIcon } from './nav-icon';
import { NavLink, navItemName } from './nav-link';
import { hasHref, type NavPresentationProps } from './nav-state';
import type { NavItem } from './sidebar-nav-items';
import { navItemClass } from './sidebar-styles';
import { UserMenu, type UserMenuProps } from './user-menu';

type RailItemProps = Omit<NavPresentationProps, 'sections'> & { readonly item: NavItem };

const ICON_BUTTON = 'mx-auto size-11 justify-center';

/** Grupo: o ícone abre os itens ao lado, já que não há espaço para expandir. */
function RailGroup({ item, activeHref, pendingHref, onItemClick }: RailItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { containerRef, popoverRef, closeAndRefocus } = usePopover(isOpen, () => setIsOpen(false), {
    side: 'right',
  });
  // A página do próprio grupo, quando existe, é o primeiro item da lista.
  const links = [item, ...(item.children ?? [])].filter(hasHref);
  const isActive = links.some(({ href }) => href === activeHref);

  return (
    <div
      ref={containerRef}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !event.currentTarget.contains(next)) setIsOpen(false);
      }}
    >
      <Tooltip label={item.label} disabled={isOpen}>
        <button
          type="button"
          aria-label={item.label}
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
          className={navItemClass(isActive || isOpen, cn(ICON_BUTTON, 'cursor-pointer'))}
        >
          <NavIcon
            paths={item.iconPaths}
            isActive={isActive}
            isPending={links.some(({ href }) => href === pendingHref)}
          />
        </button>
      </Tooltip>

      {isOpen && (
        <div
          ref={popoverRef}
          popover="manual"
          className="absolute z-50 w-64 animate-fade-in rounded-card border border-sidebar-border bg-sidebar p-2 text-sidebar-foreground shadow-lg"
        >
          {item.href == null && (
            <p className="px-3 pb-1 pt-1.5 text-xs font-semibold text-sidebar-muted-foreground" aria-hidden="true">
              {item.label}
            </p>
          )}
          <ul aria-label={item.label} className="space-y-0.5">
            {links.map((link) => {
              const isCurrent = link.href === activeHref;
              return (
                <li key={link.href}>
                  <NavLink
                    item={link}
                    isCurrent={isCurrent}
                    onClick={() => {
                      closeAndRefocus();
                      onItemClick(link);
                    }}
                    className={navItemClass(isCurrent, 'gap-2.5 px-3 py-2 text-sm')}
                  >
                    <NavIcon paths={link.iconPaths} size="sm" isActive={isCurrent} />
                    {link.label}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function RailItem(props: RailItemProps) {
  const { item, activeHref, pendingHref, onItemClick } = props;
  if (item.children && item.children.length > 0) return <RailGroup {...props} />;
  if (!hasHref(item)) return null;

  const isCurrent = item.href === activeHref;
  return (
    <Tooltip label={navItemName(item)}>
      <NavLink
        item={item}
        isCurrent={isCurrent}
        iconOnly
        onClick={() => onItemClick(item)}
        className={navItemClass(isCurrent, cn(ICON_BUTTON, 'relative'))}
      >
        <NavIcon paths={item.iconPaths} isActive={isCurrent} isPending={pendingHref === item.href} />
        {item.opensNewTab && (
          <ExternalLink className="absolute right-1 top-1 size-3" aria-hidden="true" />
        )}
      </NavLink>
    </Tooltip>
  );
}

interface SidebarRailProps extends NavPresentationProps {
  readonly userMenu: Omit<UserMenuProps, 'compact'>;
}

/** Menu recolhido: só ícones, com nome acessível e dica. */
export function SidebarRail({ sections, userMenu, ...nav }: SidebarRailProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center justify-center border-b border-sidebar-border">
        <Logo scope="system" variant="mark" />
      </div>

      <nav
        aria-label="Principal"
        className="scrollbar-none min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain py-4"
      >
        {sections.map(({ title, items }) => (
          <div
            key={title ?? 'trabalho'}
            className="space-y-1 border-sidebar-border not-first:border-t not-first:pt-3"
          >
            {items.map((item) => (
              <RailItem key={item.href ?? item.label} item={item} {...nav} />
            ))}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sidebar-border py-3">
        <UserMenu {...userMenu} compact />
      </div>
    </div>
  );
}
