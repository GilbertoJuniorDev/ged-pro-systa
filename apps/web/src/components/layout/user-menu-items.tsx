'use client';

import type { KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { ArrowLeftRight, CreditCard, LogOut, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

const SUBSCRIPTION_HREF = '/configuracoes/assinatura';
const ITEM =
  'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const ITEM_NEUTRAL = cn(ITEM, 'text-foreground hover:bg-foreground/5');
const ICON = 'size-4 shrink-0';

/** Setas, Home e End percorrem os itens, como em todo `role="menu"`. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const current = items.findIndex((item) => item === document.activeElement);
  const targets: Readonly<Record<string, number>> = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (Math.max(current, 0) - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  };
  const target = targets[event.key];
  if (target === undefined) return;
  event.preventDefault();
  items[target]?.focus();
}

interface UserMenuItemsProps {
  readonly label: string;
  readonly isSuperAdmin: boolean;
  readonly canSwitchDepartment: boolean;
  /** Fecha o menu e devolve o foco ao botão dele. */
  readonly onDone: () => void;
  readonly onLinkClick?: (href: string) => void;
}

export function UserMenuItems({
  label,
  isSuperAdmin,
  canSwitchDepartment,
  onDone,
  onLinkClick,
}: UserMenuItemsProps) {
  const { update } = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();
  const isDark = resolvedTheme === 'dark';
  const ThemeIcon = isDark ? Sun : Moon;

  async function handleSwitchDepartment(): Promise<void> {
    onDone();
    await update({ selectedDepartmentId: null, viewMode: null });
    router.push('/selecionar-departamento');
  }

  return (
    <div
      role="menu"
      aria-label={label}
      className="pt-1"
      onKeyDown={(event) => {
        // O Tab segue a partir do botão do menu.
        if (event.key === 'Tab') onDone();
        else moveFocus(event);
      }}
    >
      <button
        role="menuitem"
        type="button"
        className={ITEM_NEUTRAL}
        onClick={() => {
          setTheme(isDark ? 'light' : 'dark');
          onDone();
        }}
      >
        <ThemeIcon className={ICON} aria-hidden="true" />
        {isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
      </button>
      {isSuperAdmin && (
        <Link
          role="menuitem"
          href={SUBSCRIPTION_HREF}
          className={ITEM_NEUTRAL}
          onClick={() => {
            onDone();
            onLinkClick?.(SUBSCRIPTION_HREF);
          }}
        >
          <CreditCard className={ICON} aria-hidden="true" />
          Minha assinatura
        </Link>
      )}
      {canSwitchDepartment && (
        <button role="menuitem" type="button" onClick={handleSwitchDepartment} className={ITEM_NEUTRAL}>
          <ArrowLeftRight className={ICON} aria-hidden="true" />
          Trocar Departamento
        </button>
      )}
      <button
        role="menuitem"
        type="button"
        onClick={() => signOut({ callbackUrl: '/login' })}
        className={cn(ITEM, 'text-danger hover:bg-danger/10')}
      >
        <LogOut className={ICON} aria-hidden="true" />
        Sair
      </button>
    </div>
  );
}
