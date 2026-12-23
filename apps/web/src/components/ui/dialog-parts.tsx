import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const BUTTON =
  'min-h-11 cursor-pointer rounded-pill px-4 py-2 md:px-5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated disabled:cursor-not-allowed disabled:opacity-50';

interface DialogHeaderProps {
  readonly titleId: string;
  readonly title: string;
  readonly isPending: boolean;
  readonly onClose: () => void;
}

/** O título e o X da janela. */
export function DialogHeader({ titleId, title, isPending, onClose }: DialogHeaderProps) {
  return (
    <header className="flex shrink-0 items-start justify-between gap-3 pb-1 pl-6 pr-3 pt-3">
      <h2 id={titleId} className="min-w-0 break-words pt-2.5 text-lg font-semibold leading-6">
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        disabled={isPending}
        aria-label="Fechar"
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </header>
  );
}

interface DialogFooterProps {
  readonly cancelLabel: string;
  readonly submitLabel: string | undefined;
  readonly submitDisabled: boolean;
  readonly tone: 'default' | 'danger';
  readonly isPending: boolean;
  readonly onCancel: () => void;
}

/** Cancelar e enviar, fixos no rodapé da janela com formulário. */
export function DialogFooter({
  cancelLabel,
  submitLabel,
  submitDisabled,
  tone,
  isPending,
  onCancel,
}: DialogFooterProps) {
  return (
    <footer
      data-dialog-footer
      className="flex shrink-0 gap-3 border-t border-border px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:grow md:justify-end md:*:grow-0"
    >
      <button
        type="button"
        onClick={onCancel}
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
        {submitLabel}
      </button>
    </footer>
  );
}
