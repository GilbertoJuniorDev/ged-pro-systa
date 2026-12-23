'use client';

import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Ellipsis, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePopover } from './use-popover';

interface MenuActionBase {
  readonly label: string;
  readonly icon?: LucideIcon;
  /** Ato destrutivo: vai para o fim do menu, depois de um separador. */
  readonly tone?: 'danger';
  /** Desabilita a ação e mostra o motivo. Não há como desabilitar sem explicar. */
  readonly disabledReason?: string;
}

export type MenuAction = MenuActionBase &
  ({ readonly onSelect: () => void; readonly href?: undefined } | { readonly href: string; readonly onSelect?: undefined });

interface ActionMenuProps {
  /** Sobre o que as ações agem; dá nome ao botão ("Ações de {target}"). */
  readonly target: string;
  /** `false` é ignorado, para escrever `podeEditar && {…}`. */
  readonly actions: readonly (MenuAction | false)[];
  /** Usa o menu mesmo com uma ação só, para um ato destrutivo não ficar a um clique. */
  readonly alwaysMenu?: boolean;
}

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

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

function MenuItem({ action, onDone }: { readonly action: MenuAction; readonly onDone: () => void }) {
  const reasonId = useId();
  const { label, icon: Icon, tone, disabledReason, href, onSelect } = action;
  const isDisabled = disabledReason !== undefined;
  const className = cn(
    'flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm transition-colors focus-visible:ring-inset',
    FOCUS,
    isDisabled
      ? 'cursor-not-allowed text-muted-foreground'
      : tone === 'danger'
        ? 'cursor-pointer text-danger hover:bg-danger/10'
        : 'cursor-pointer text-foreground hover:bg-foreground/5',
  );
  const content = (
    <>
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0">
        {label}
        {isDisabled && (
          <span id={reasonId} className="block text-xs">
            {disabledReason}
          </span>
        )}
      </span>
    </>
  );

  if (href !== undefined && !isDisabled) {
    return (
      <Link role="menuitem" href={href} onClick={onDone} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      role="menuitem"
      aria-label={label}
      aria-disabled={isDisabled || undefined}
      aria-describedby={isDisabled ? reasonId : undefined}
      onClick={() => {
        if (isDisabled) return;
        // O foco volta ao botão antes da ação: a janela que ela abrir o devolve para lá.
        onDone();
        onSelect?.();
      }}
      className={className}
    >
      {content}
    </button>
  );
}

function SingleAction({ target, action }: { readonly target: string; readonly action: MenuAction }) {
  const { label, tone, href, onSelect } = action;
  const props = {
    'aria-label': `${label}: ${target}`,
    className: cn(
      'inline-flex min-h-11 cursor-pointer items-center rounded-pill px-3 text-sm font-medium transition-colors',
      FOCUS,
      tone === 'danger' ? 'text-danger hover:bg-danger/10' : 'text-primary hover:bg-foreground/5',
    ),
  };
  return href !== undefined ? (
    <Link {...props} href={href}>
      {label}
    </Link>
  ) : (
    <button {...props} type="button" onClick={onSelect}>
      {label}
    </button>
  );
}

/** Ações de um item num menu. Com uma ação só, mostra o próprio botão dela. */
export function ActionMenu({ target, actions, alwaysMenu = false }: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { containerRef, popoverRef, closeAndRefocus } = usePopover(isOpen, () => setIsOpen(false));

  useEffect(() => {
    if (!isOpen) return;
    popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [isOpen, popoverRef]);

  const available = actions.filter((action): action is MenuAction => action !== false);
  const [first] = available;
  if (!first) return null;
  if (!alwaysMenu && available.length === 1 && first.disabledReason === undefined) {
    return <SingleAction target={target} action={first} />;
  }

  const neutral = available.filter(({ tone }) => tone !== 'danger');
  const destructive = available.filter(({ tone }) => tone === 'danger');
  const name = `Ações de ${target}`;
  const renderItem = (action: MenuAction) => (
    <MenuItem key={action.label} action={action} onDone={closeAndRefocus} />
  );

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          setIsOpen(true);
        }}
        className={cn(
          'flex size-11 cursor-pointer items-center justify-center rounded-pill text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground',
          FOCUS,
          isOpen && 'bg-foreground/5 text-foreground',
        )}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          popover="manual"
          className="absolute z-50 w-64 animate-fade-in rounded-card border border-border bg-surface-elevated p-1.5 text-left text-foreground shadow-lg"
        >
          <div
            role="menu"
            aria-label={name}
            onKeyDown={(event) => {
              // O Tab segue a partir do botão do menu.
              if (event.key === 'Tab') closeAndRefocus();
              else moveFocus(event);
            }}
          >
            {neutral.map(renderItem)}
            {neutral.length > 0 && destructive.length > 0 && (
              <div role="separator" className="my-1.5 border-t border-border" />
            )}
            {destructive.map(renderItem)}
          </div>
        </div>
      )}
    </div>
  );
}
