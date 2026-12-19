'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModoUso } from '@ged/types';
import { Tooltip } from '@/components/ui/tooltip';
import { usePopover } from '@/components/ui/use-popover';
import { cn } from '@/lib/utils';
import { navItemClass } from './sidebar-styles';
import { UserMenuItems } from './user-menu-items';

export interface UserMenuProps {
  readonly user: {
    readonly name?: string | null;
    readonly email?: string | null;
    readonly role?: string;
  };
  readonly departamentos?: readonly { id: string; nome: string }[];
  /** Departamento em uso. Na barra recolhida ele só aparece aqui. */
  readonly departmentLabel?: string;
  readonly modoUso?: ModoUso;
  /** Chamado ao seguir um link do menu. */
  readonly onLinkClick?: (href: string) => void;
  /** Só o avatar, com o menu aberto ao lado (barra recolhida). */
  readonly compact?: boolean;
}

function getInitials(name?: string | null): string {
  if (!name) return '?';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function UserMenu({
  user,
  departamentos,
  departmentLabel,
  modoUso,
  onLinkClick,
  compact = false,
}: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { containerRef, popoverRef, closeAndRefocus } = usePopover(isOpen, () => setIsOpen(false), {
    side: compact ? 'right' : 'bottom',
  });
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const canSwitchDepartment =
    (departamentos?.length ?? 0) > 0 || isSuperAdmin || user.role === 'ADMIN';
  const menuLabel = user.name ? `Menu de ${user.name}` : 'Menu do usuário';

  useEffect(() => {
    if (isOpen) popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [isOpen, popoverRef]);

  const avatar = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sidebar-highlight/40 bg-sidebar-accent text-sm font-bold text-sidebar-highlight">
      {getInitials(user.name)}
    </span>
  );
  const triggerProps = {
    type: 'button',
    onClick: () => setIsOpen((prev) => !prev),
    'aria-expanded': isOpen,
    'aria-haspopup': 'menu',
  } as const;

  return (
    <div ref={containerRef} className="relative">
      {compact ? (
        <Tooltip label={menuLabel} disabled={isOpen}>
          <button
            {...triggerProps}
            aria-label={menuLabel}
            className={navItemClass(isOpen, 'mx-auto size-11 cursor-pointer justify-center')}
          >
            {avatar}
          </button>
        </Tooltip>
      ) : (
        <button {...triggerProps} className={navItemClass(isOpen, 'w-full cursor-pointer gap-3 px-3 py-2')}>
          {avatar}
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate text-sm font-medium text-sidebar-foreground">{user.name}</span>
            <span className="block truncate text-xs font-normal text-sidebar-muted-foreground">
              {user.email}
            </span>
          </span>
          <ChevronDown
            className={cn('size-4 shrink-0 transition-transform duration-(--motion-base)', isOpen && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      )}

      {isOpen && (
        <div
          ref={popoverRef}
          popover="manual"
          className="absolute bottom-full z-50 mb-2 w-60 animate-fade-in rounded-card border border-border bg-surface-elevated p-1.5 text-foreground shadow-lg"
        >
          <div className="break-words border-b border-border px-3 py-2">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="text-xs text-muted-foreground">{user.email}</p>
            {compact && departmentLabel != null && (
              <p className="mt-1 text-xs text-muted-foreground">
                {departmentLabel} · Modo {modoUso}
              </p>
            )}
          </div>
          <UserMenuItems
            label={menuLabel}
            isSuperAdmin={isSuperAdmin}
            canSwitchDepartment={canSwitchDepartment}
            onDone={closeAndRefocus}
            onLinkClick={onLinkClick}
          />
        </div>
      )}
    </div>
  );
}
