'use client';

import { Building2, Eye, X } from 'lucide-react';
import { Logo } from '@/components/branding/logo';
import { cn } from '@/lib/utils';
import type { NavPresentationProps } from './nav-state';
import { SidebarAccordion } from './sidebar-accordion';
import { SIDEBAR_FOCUS } from './sidebar-styles';
import { UserMenu, type UserMenuProps } from './user-menu';

interface SidebarPanelProps extends NavPresentationProps {
  readonly userMenu: Omit<UserMenuProps, 'compact'>;
  readonly isAdminView: boolean;
  /** Só na gaveta: mostra o X. */
  readonly onClose?: () => void;
}

/** Menu completo, com textos: coluna fixa nas telas largas e conteúdo da gaveta. */
export function SidebarPanel({ sections, userMenu, isAdminView, onClose, ...nav }: SidebarPanelProps) {
  const { departmentLabel, modoUso } = userMenu;
  const DepartmentIcon = isAdminView ? Eye : Building2;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border pl-6 pr-2.5">
        <Logo scope="system" onSidebar />
        {onClose && (
          <button
            type="button"
            data-autofocus
            onClick={onClose}
            aria-label="Fechar menu"
            className={cn(
              'flex size-11 cursor-pointer items-center justify-center rounded-full text-sidebar-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground',
              SIDEBAR_FOCUS,
            )}
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav
        aria-label="Principal"
        className="scrollbar-none min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4"
      >
        {sections.map(({ title, items }) => (
          <div key={title ?? 'trabalho'} className="space-y-1">
            {title && (
              <div className="flex items-center gap-2 px-3 pb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sidebar-muted-foreground">
                  {title}
                </span>
                <span className="h-px flex-1 bg-sidebar-border" />
              </div>
            )}
            {items.map((item) => (
              <SidebarAccordion key={item.href ?? item.label} item={item} {...nav} />
            ))}
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-sidebar-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {departmentLabel != null && (
          <div className="flex items-center gap-1.5 px-2 text-xs text-sidebar-muted-foreground">
            <DepartmentIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate" title={departmentLabel}>
              {departmentLabel}
            </span>
            <span className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-sidebar-highlight ring-1 ring-inset ring-sidebar-highlight/40">
              Modo {modoUso}
            </span>
          </div>
        )}
        <UserMenu {...userMenu} />
      </div>
    </div>
  );
}
