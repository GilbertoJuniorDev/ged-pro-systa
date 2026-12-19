'use client';

import { X } from 'lucide-react';
import { Logo } from '@/components/branding/logo';
import { cn } from '@/lib/utils';
import type { NavPresentationProps } from './nav-state';
import { SidebarAccordion } from './sidebar-accordion';
import { SIDEBAR_FOCUS } from './sidebar-styles';
import { UserMenu, type UserMenuProps } from './user-menu';

interface SidebarPanelProps extends NavPresentationProps {
  readonly userMenu: Omit<UserMenuProps, 'compact'>;
  /** Só na gaveta: mostra o X. */
  readonly onClose?: () => void;
}

/** Menu completo, com textos: coluna fixa nas telas largas e conteúdo da gaveta. */
export function SidebarPanel({ sections, userMenu, onClose, ...nav }: SidebarPanelProps) {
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

      <div className="shrink-0 border-t border-sidebar-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <UserMenu {...userMenu} />
      </div>
    </div>
  );
}
