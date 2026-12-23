import type { AppearancePart, SaveOutcome } from '@/hooks/use-appearance';
import type { LogoScope } from '@/lib/appearance';
import { LOGO_LABEL } from './logos';

interface Props {
  readonly scope: LogoScope;
  readonly isDirty: boolean;
  readonly isPending: boolean;
  /** Resultado do último envio, enquanto houver o que tentar de novo. */
  readonly outcome: SaveOutcome | null;
}

export function SaveBar({ scope, isDirty, isPending, outcome }: Props) {
  const nameOf = (part: AppearancePart): string => {
    if (part !== 'settings') return LOGO_LABEL[part];
    return scope === 'portal' ? 'Cores e textos' : 'Cores';
  };

  return (
    <div className="space-y-4 border-t border-border pt-6">
      {outcome && outcome.failed.length > 0 && (
        <div role="alert" className="rounded-control border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-foreground">
          <p className="font-medium">
            {outcome.saved.length > 0 ? 'Só uma parte foi salva.' : 'Nada foi salvo.'}
          </p>
          {outcome.saved.length > 0 && <p>Salvo: {outcome.saved.map(nameOf).join('; ')}.</p>}
          <p>Não foi salvo:</p>
          <ul className="list-disc pl-5">
            {outcome.failed.map(({ part, message }) => (
              <li key={part}>
                {nameOf(part)}: {message}
              </li>
            ))}
          </ul>
          <p>O que falta continua no formulário para você tentar de novo.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <p role="status" className="text-sm text-muted-foreground">
          {isDirty && !isPending ? 'Há alterações não salvas.' : ''}
        </p>
        <button
          type="submit"
          disabled={!isDirty || isPending}
          className="min-h-11 cursor-pointer rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </div>
    </div>
  );
}
