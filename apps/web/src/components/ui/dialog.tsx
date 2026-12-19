'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLeaveGuard, useModal, wrapTab } from './use-modal';

const SIZES = { sm: 'md:max-w-sm', md: 'md:max-w-lg', lg: 'md:max-w-3xl' } as const;

const BUTTON =
  'min-h-11 cursor-pointer rounded-pill px-5 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated disabled:cursor-not-allowed disabled:opacity-50';

interface BaseProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  /** Só é chamado quando a janela pode mesmo fechar: sem envio em curso e com o descarte aceito. */
  readonly onClose: () => void;
  readonly size?: keyof typeof SIZES;
  /** Pergunta curta: continua pequena no celular, em vez de ocupar a tela inteira. */
  readonly compact?: boolean;
  readonly cancelLabel?: string;
}

interface SubmitProps {
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => unknown;
  readonly submitLabel: string;
  readonly pendingLabel: string;
  readonly submitDisabled?: boolean;
  readonly tone?: 'default' | 'danger';
  /** Envio em curso: nada fecha a janela. */
  readonly isPending?: boolean;
  /** Há dados não salvos: toda forma de fechar pede confirmação antes. */
  readonly isDirty?: boolean;
}

type ReadOnlyProps = { readonly [K in keyof SubmitProps]?: never };

export type DialogProps = BaseProps & (SubmitProps | ReadOnlyProps);

/**
 * Janela base. Monte-a para abrir e desmonte-a em `onClose`. Com `onSubmit`, o conteúdo é um
 * `<form>` com Cancelar e enviar fixos no rodapé; sem ele, só há o X. Receita em
 * `apps/web/CLAUDE.md`.
 */
export function Dialog({
  title,
  description,
  children,
  onClose,
  size = 'md',
  compact = false,
  cancelLabel = 'Cancelar',
  onSubmit,
  submitLabel,
  pendingLabel,
  submitDisabled = false,
  tone = 'default',
  isPending = false,
  isDirty = false,
}: DialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLFormElement & HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const [isDiscarding, setIsDiscarding] = useState(false);

  function requestClose(): void {
    if (isPending) return;
    if (isDirty) setIsDiscarding(true);
    else onClose();
  }

  const isOnTop = useModal(dialogRef, requestClose);
  useLeaveGuard(isPending || isDirty, requestClose);

  // O botão de enviar tinha o foco e acaba de ser desabilitado.
  useEffect(() => {
    if (isPending) panelRef.current?.focus();
  }, [isPending]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    event.stopPropagation(); // a janela pode estar dentro de outro formulário na árvore do React
    if (!isPending && !submitDisabled) void onSubmit?.(event);
  }

  const Panel = onSubmit ? 'form' : 'div';

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        aria-busy={isPending}
        onKeyDown={wrapTab}
        onPointerDown={(event) => {
          pressedOutside.current = event.target === event.currentTarget && isOnTop();
        }}
        onPointerUp={(event) => {
          if (event.target !== event.currentTarget) pressedOutside.current = false;
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && pressedOutside.current) requestClose();
          pressedOutside.current = false;
        }}
        onCancel={(event) => {
          // O `cancel` de um <input type="file"> também chega aqui.
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          requestClose();
        }}
        onClose={(event) => {
          // O navegador pode fechar sem perguntar (voltar do Android repetido): reabre e pergunta.
          if (event.target !== event.currentTarget || event.currentTarget.open) return;
          event.currentTarget.showModal();
          requestClose();
        }}
        className={cn(
          'fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-center justify-center overflow-hidden bg-transparent text-foreground open:flex backdrop:bg-background/80 backdrop:backdrop-blur-sm',
          compact ? 'p-4' : 'md:p-4',
        )}
      >
        <Panel
          ref={panelRef}
          data-dialog-panel
          tabIndex={-1}
          {...(onSubmit ? { onSubmit: handleSubmit, noValidate: true } : {})}
          className={cn(
            'flex w-full animate-scale-in flex-col overflow-hidden border-border shadow-xl focus:outline-none',
            compact
              ? 'glass max-h-full max-w-sm rounded-dialog border'
              : cn(
                  'h-full bg-surface-elevated md:h-auto md:max-h-full md:rounded-dialog md:border',
                  SIZES[size],
                ),
          )}
        >
          <header className="flex shrink-0 items-start justify-between gap-3 pl-6 pr-3 pt-3">
            <h2 id={`${id}-title`} className="min-w-0 break-words pt-2.5 text-lg font-semibold leading-6">
              {title}
            </h2>
            <button
              type="button"
              onClick={requestClose}
              disabled={isPending}
              aria-label="Fechar"
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <div
            data-dialog-body
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain break-words px-6 pb-6 pt-1"
          >
            {description && (
              <div id={`${id}-description`} className="text-sm text-muted-foreground">
                {description}
              </div>
            )}
            {children}
          </div>

          {onSubmit && (
            <footer
              data-dialog-footer
              className="flex shrink-0 gap-3 border-t border-border px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:flex-1 md:justify-end md:*:flex-none"
            >
              <button
                type="button"
                onClick={requestClose}
                disabled={isPending}
                className={cn(BUTTON, 'border border-border text-foreground hover:bg-foreground/5')}
              >
                {cancelLabel}
              </button>
              <button
                type="submit"
                disabled={isPending || submitDisabled}
                className={cn(
                  BUTTON,
                  tone === 'danger'
                    ? 'bg-danger text-background hover:bg-danger/90'
                    : 'bg-primary text-primary-foreground hover:bg-primary-hover',
                )}
              >
                {isPending ? pendingLabel : submitLabel}
              </button>
            </footer>
          )}
        </Panel>
      </dialog>

      {isDiscarding && (
        <Dialog
          compact
          title="Descartar alterações?"
          description="O que você preencheu nesta janela será perdido."
          cancelLabel="Continuar editando"
          submitLabel="Descartar"
          pendingLabel="Descartando…"
          tone="danger"
          onClose={() => setIsDiscarding(false)}
          onSubmit={onClose}
        />
      )}
    </>
  );
}
