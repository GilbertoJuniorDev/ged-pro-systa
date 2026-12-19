'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/branding/logo';
import { Tooltip } from '@/components/ui/tooltip';
import { usePopover } from '@/components/ui/use-popover';
import { cn } from '@/lib/utils';
import { NavIcon } from './nav-icon';
import { findActiveChildHref, matchesHref, type NavPresentationProps } from './nav-state';
import type { NavItem } from './sidebar-nav-items';
import { navItemClass } from './sidebar-styles';
import { UserMenu, type UserMenuProps } from './user-menu';

type RailItemProps = Omit<NavPresentationProps, 'sections'> & { readonly item: NavItem };

const ICON_BUTTON = 'mx-auto size-11 justify-center';

/** Grupo: o ícone abre os itens ao lado, já que não há espaço para expandir. */
function RailGroup({ item, pathname, pendingHref, onLinkClick }: RailItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { containerRef, popoverRef, closeAndRefocus } = usePopover(isOpen, () => setIsOpen(false), {
    side: 'right',
  });
  const activeChildHref = findActiveChildHref(item.children, pathname);
  const isOwnPage = item.href != null && pathname === item.href;
  const isActive = isOwnPage || activeChildHref != null;
  // A página do próprio grupo, quando existe, é o primeiro item da lista.
  const links = [...(item.href == null ? [] : [item]), ...(item.children ?? [])];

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
            isPending={links.some(({ href }) => href != null && href === pendingHref)}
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
            {links.map(({ href, label, iconPaths }) => {
              if (href == null) return null;
              const isCurrent = href === item.href ? isOwnPage : href === activeChildHref;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => {
                      closeAndRefocus();
                      onLinkClick(href);
                    }}
                    className={navItemClass(isCurrent, 'gap-2.5 px-3 py-2 text-sm')}
                  >
                    <NavIcon paths={iconPaths} size="sm" isActive={isCurrent} />
                    {label}
                  </Link>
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
  const { item, pathname, pendingHref, onLinkClick } = props;
  const { href } = item;
  if (item.children && item.children.length > 0) return <RailGroup {...props} />;
  if (href == null) return null;

  const isCurrent = matchesHref(pathname, href);
  return (
    <Tooltip label={item.label}>
      <Link
        href={href}
        aria-label={item.label}
        aria-current={isCurrent ? 'page' : undefined}
        onClick={() => onLinkClick(href)}
        className={navItemClass(isCurrent, ICON_BUTTON)}
      >
        <NavIcon paths={item.iconPaths} isActive={isCurrent} isPending={pendingHref === href} />
      </Link>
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
