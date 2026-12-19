'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useNavigation } from '@/providers/navigation-provider';
import { useModoUso } from '@/hooks/use-modo-uso';
import { findActiveHref, type NavLinkItem } from './nav-state';
import { SidebarDrawer } from './sidebar-drawer';
import { SidebarPanel } from './sidebar-panel';
import { SidebarRail } from './sidebar-rail';
import { useNavSections } from './use-nav-sections';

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
  const { modoUso } = useModoUso();
  const sections = useNavSections();
  const isAdminView = viewMode === 'admin';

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

  const nav = {
    sections,
    activeHref: findActiveHref(sections, pathname),
    pendingHref,
    onItemClick: ({ href, opensNewTab }: NavLinkItem) => {
      // Em nova aba esta tela continua onde está: não há carregamento a indicar.
      if (opensNewTab) onClose();
      else handleLinkClick(href);
    },
  };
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
