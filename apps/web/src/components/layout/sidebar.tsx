'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useNavigation } from '@/providers/navigation-provider';
import { usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import type { NavSection } from './nav-state';
import { ADMIN_NAV_ITEMS, NAV_ITEMS, type NavItem } from './sidebar-nav-items';
import { SidebarDrawer } from './sidebar-drawer';
import { SidebarPanel } from './sidebar-panel';
import { SidebarRail } from './sidebar-rail';

interface SidebarProps {
  readonly user: {
    readonly name?: string | null;
    readonly email?: string | null;
    readonly role?: string;
  };
  /** Gaveta aberta (só abaixo de 1024 px). */
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly viewMode?: 'department' | 'admin' | null;
  readonly selectedDepartmentId?: string | null;
  readonly departamentos?: readonly { id: string; nome: string }[];
}

function matchesRequiredRole(requiredRole: NavItem['requiredRole'], role?: string): boolean {
  if (requiredRole == null) return true;
  const allowedRoles = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
  return allowedRoles.some((allowedRole) => allowedRole === role);
}

function filterItems(items: readonly NavItem[], isVisible: (item: NavItem) => boolean): NavItem[] {
  return items
    .filter(isVisible)
    .map((item) => ({ ...item, children: item.children?.filter(isVisible) }));
}

/**
 * Menu em três formas: gaveta abaixo de 1024 px, ícones até 1279 px e completo daí em diante.
 * As duas fixas vão sempre no HTML e o CSS mostra uma: o servidor não conhece a largura, e
 * escolher no navegador faria a página saltar ao abrir.
 */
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
  const isAdminView = viewMode === 'admin';
  const canSeeAdminNav = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

  const sections: NavSection[] = [];
  if (!isAdminView) {
    sections.push({
      items: filterItems(
        NAV_ITEMS,
        (item) =>
          (item.moduloSlug == null || hasModuleAccess(item.moduloSlug)) &&
          permiteModo(item.requiredModo) &&
          (item.requiredPermission == null || hasPermission(item.requiredPermission)),
      ),
    });
  }
  if (canSeeAdminNav) {
    sections.push({
      title: 'Sistema',
      items: filterItems(ADMIN_NAV_ITEMS, (item) => matchesRequiredRole(item.requiredRole, user.role)),
    });
  }

  // Também no voltar do navegador, que troca a tela sem passar por um item do menu.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    setPendingHref(null);
    onCloseRef.current();
  }, [pathname]);

  function handleLinkClick(href: string) {
    if (href !== pathname) {
      setPendingHref(href);
      startNavigation();
    }
    onClose();
  }

  const nav = { sections, pathname, pendingHref, onLinkClick: handleLinkClick };
  const userMenu = {
    user,
    departamentos,
    departmentLabel: isAdminView
      ? 'Visualização Admin'
      : departamentos?.find((d) => d.id === selectedDepartmentId)?.nome,
    modoUso,
    onLinkClick: handleLinkClick,
  };

  return (
    <>
      <aside className="dark hidden w-18 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:block xl:w-64">
        <div className="h-full xl:hidden">
          <SidebarRail {...nav} userMenu={userMenu} />
        </div>
        <div className="hidden h-full xl:block">
          <SidebarPanel {...nav} userMenu={userMenu} isAdminView={isAdminView} />
        </div>
      </aside>

      {isOpen && (
        <SidebarDrawer onClose={onClose}>
          <SidebarPanel {...nav} userMenu={userMenu} isAdminView={isAdminView} onClose={onClose} />
        </SidebarDrawer>
      )}
    </>
  );
}
