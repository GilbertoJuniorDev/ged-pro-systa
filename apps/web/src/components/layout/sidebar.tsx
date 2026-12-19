'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserMenu } from './user-menu';
import { NAV_ITEMS, ADMIN_NAV_ITEMS } from './sidebar-nav-items';
import type { NavItem } from './sidebar-nav-items';
import { useNavigation } from '@/providers/navigation-provider';
import { usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Spinner } from '@/components/ui/spinner';
import { ThemeToggle } from './theme-toggle';
import { Logo } from '@/components/branding/logo';

interface SidebarProps {
  readonly user: {
    readonly name?: string | null;
    readonly email?: string | null;
    readonly role?: string;
  };
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly viewMode?: 'department' | 'admin' | null;
  readonly selectedDepartmentId?: string | null;
  readonly departamentos?: readonly { id: string; nome: string }[];
}

interface AccordionItemProps {
  readonly item: NavItem;
  readonly pathname: string;
  readonly pendingHref: string | null;
  readonly onLinkClick: (href: string) => void;
}

function matchesHref(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/');
}

/**
 * Entre os filhos que casam com a rota atual, vence o href mais longo — assim
 * `/documents/upload` acende só "Protocolar", e não também "Inventário" (`/documents`).
 */
function findActiveChildHref(children: readonly NavItem[] | undefined, pathname: string) {
  return (
    children?.reduce<string | null>((longest, child) => {
      if (child.href == null || !matchesHref(pathname, child.href)) return longest;
      return longest == null || child.href.length > longest.length ? child.href : longest;
    }, null) ?? null
  );
}

function AccordionItem({ item, pathname, pendingHref, onLinkClick }: AccordionItemProps) {
  const activeChildHref = findActiveChildHref(item.children, pathname);
  const isParentActive = (item.href != null && pathname === item.href) || activeChildHref != null;

  const [isOpen, setIsOpen] = useState<boolean>(isParentActive);

  useEffect(() => {
    if (isParentActive) setIsOpen(true);
  }, [isParentActive]);

  if (!item.children || item.children.length === 0) {
    if (item.href == null) return null;
    const leafHref = item.href;
    const isActive = matchesHref(pathname, leafHref);
    const isPending = pendingHref === leafHref;
    return (
      <Link
        href={leafHref}
        onClick={() => onLinkClick(leafHref)}
        className={`flex items-center px-3 py-2.5 rounded-lg font-medium transition-all duration-200 ease-in-out ${
          isActive
            ? 'bg-primary-soft text-primary'
            : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
        }`}
      >
        {isPending ? (
          <Spinner size="sm" className="mr-3 text-primary" />
        ) : (
          <svg className="w-5 h-5 mr-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            {item.iconPaths.map((d, i) => (
              <path key={i} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
            ))}
          </svg>
        )}
        {item.label}
      </Link>
    );
  }

  const parentHref = item.href;
  const isPending = parentHref != null && pendingHref === parentHref;

  const parentIcon = isPending ? (
    <Spinner size="sm" className="mr-3 text-primary" />
  ) : (
    <svg className="w-5 h-5 mr-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      {item.iconPaths.map((d, i) => (
        <path key={i} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
      ))}
    </svg>
  );

  const chevron = (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-in-out ${isOpen ? 'rotate-180' : ''}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );

  const idleClasses =
    'text-muted-foreground hover:bg-foreground/5 hover:text-foreground';

  return (
    <div>
      {parentHref == null ? (
        // Cabeçalho de grupo: não navega, só expande. O preenchimento primary-soft é
        // reservado para a página atual, então aqui o ativo é só no texto.
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isOpen ? `Recolher ${item.label}` : `Expandir ${item.label}`}
          className={`flex w-full items-center rounded-lg px-3 py-2.5 font-medium transition-all duration-200 ease-in-out ${
            isParentActive
              ? 'font-semibold text-primary hover:bg-foreground/5'
              : idleClasses
          }`}
        >
          {parentIcon}
          <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          {chevron}
        </button>
      ) : (
        <div
          className={`flex items-center rounded-lg font-medium transition-all duration-200 ease-in-out ${
            isParentActive
              ? 'bg-primary-soft text-primary'
              : idleClasses
          }`}
        >
          <Link
            href={parentHref}
            onClick={() => onLinkClick(parentHref)}
            className="flex min-w-0 flex-1 items-center px-3 py-2.5"
          >
            {parentIcon}
            <span className="truncate">{item.label}</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            aria-label={isOpen ? `Recolher ${item.label}` : `Expandir ${item.label}`}
            className="shrink-0 rounded-md p-2.5 pr-3 text-muted-foreground transition-colors hover:text-primary"
          >
            {chevron}
          </button>
        </div>
      )}

      <div
        className={`grid transition-all duration-300 ease-in-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="mt-1 space-y-0.5 pb-1">
            {item.children.map((child) => {
              if (child.href == null) return null;
              const childHref = child.href;
              const isChildActive = childHref === activeChildHref;
              const isChildPending = pendingHref === childHref;
              return (
                <Link
                  key={childHref}
                  href={childHref}
                  onClick={() => onLinkClick(childHref)}
                  className={`flex items-center pl-9 pr-3 py-2 text-sm rounded-lg font-medium transition-all duration-200 ease-in-out ${
                    isChildActive
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
                  }`}
                >
                  {isChildPending ? (
                    <Spinner size="sm" className="mr-2.5 text-primary" />
                  ) : (
                    <svg className="w-4 h-4 mr-2.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      {child.iconPaths.map((d, i) => (
                        <path key={i} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
                      ))}
                    </svg>
                  )}
                  {child.label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function matchesRequiredRole(requiredRole: NavItem['requiredRole'], role?: string): boolean {
  if (requiredRole == null) return true;
  const allowedRoles = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
  return allowedRoles.some((allowedRole) => allowedRole === role);
}

export function Sidebar({
  user,
  isOpen,
  onClose,
  viewMode,
  selectedDepartmentId,
  departamentos,
}: SidebarProps) {
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const pathname = usePathname();
  const { startNavigation } = useNavigation();
  const { hasModuleAccess, hasPermission } = usePermissions();
  const { modoUso, permite: permiteModo } = useModoUso();
  const canSeeAdminNav = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

  const isNavItemVisible = (item: NavItem) =>
    (item.moduloSlug == null || hasModuleAccess(item.moduloSlug)) &&
    permiteModo(item.requiredModo) &&
    (item.requiredPermission == null || hasPermission(item.requiredPermission));

  const visibleNavItems = NAV_ITEMS.filter(isNavItemVisible).map((item) => ({
    ...item,
    children: item.children?.filter(isNavItemVisible),
  }));

  const visibleAdminNavItems = ADMIN_NAV_ITEMS.filter((item) =>
    matchesRequiredRole(item.requiredRole, user.role),
  ).map((item) => ({
    ...item,
    children: item.children?.filter((child) => matchesRequiredRole(child.requiredRole, user.role)),
  }));

  const currentDepartmentName = departamentos?.find((d) => d.id === selectedDepartmentId)?.nome;

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  function handleLinkClick(href: string) {
    if (href !== pathname) {
      setPendingHref(href);
      startNavigation();
    }
    onClose();
  }

  return (
    <>
      <aside
        className={`w-64 border-r border-border bg-surface flex flex-col transition-transform duration-300 absolute z-30 h-full md:relative md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-6 border-b border-border">
          <Logo scope="system" />
          <button
            type="button"
            className="text-muted-foreground transition-colors hover:text-foreground md:hidden"
            onClick={onClose}
            aria-label="Fechar menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1 scrollbar-none">
          {viewMode !== 'admin' &&
            visibleNavItems.map((item) => (
              <AccordionItem
                key={item.href ?? item.label}
                item={item}
                pathname={pathname}
                pendingHref={pendingHref}
                onLinkClick={handleLinkClick}
              />
            ))}

          {canSeeAdminNav && (
            <>
              <div className="mt-4 flex items-center gap-2 px-3 pb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Sistema
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>
              {visibleAdminNavItems.map((item) => (
                <AccordionItem
                  key={item.href ?? item.label}
                  item={item}
                  pathname={pathname}
                  pendingHref={pendingHref}
                  onLinkClick={handleLinkClick}
                />
              ))}
            </>
          )}
        </nav>

        <div className="space-y-3 border-t border-border p-3">
          <div className="flex justify-end px-1">
            <ThemeToggle />
          </div>
          {(currentDepartmentName != null || viewMode === 'admin') && (
            <div className="flex items-center gap-1.5 px-2 text-[11px] text-muted-foreground">
              <svg
                className="h-3 w-3 shrink-0 opacity-70"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                {viewMode === 'admin' ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2M19 21H5m0 0H3m8-14h.01M11 11h.01M11 15h.01M7 11h.01M7 15h.01M15 11h.01M15 15h.01"
                  />
                )}
              </svg>
              <span className="truncate">
                {viewMode === 'admin' ? 'Visualização Admin' : currentDepartmentName}
              </span>
              <span className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ring-primary/40 text-primary">
                Modo {modoUso}
              </span>
            </div>
          )}
          <UserMenu user={user} departamentos={departamentos} />
        </div>
      </aside>

      {isOpen && (
        <div
          id="sidebarOverlay"
          className="fixed inset-0 z-20 animate-fade-in bg-background/60 backdrop-blur-sm md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
    </>
  );
}
