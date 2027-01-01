import type { ReactNode } from 'react';
import type { ItemGestaoDto } from '@ged/types';
import { resumoDaSelecao } from './itens';

interface Props {
  /** Nome acessível da barra. */
  readonly label: string;
  readonly itens: readonly ItemGestaoDto[];
  /** O que fazer antes de haver uma seleção. */
  readonly instrucao: string;
  readonly acao: string;
  readonly onAgir: () => void;
  readonly onLimpar: () => void;
  readonly children?: ReactNode;
}

const FOCO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/** O lote escolhido na lista, e o ato sobre ele. */
export function BarraDeSelecao({ label, itens, instrucao, acao, onAgir, onLimpar, children }: Props) {
  const vazia = itens.length === 0;
  return (
    <section
      aria-label={label}
      className="mb-4 flex flex-col gap-3 rounded-card border border-border bg-surface p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
    >
      <div className="min-w-0 text-sm">
        <p role="status" className={vazia ? 'text-muted-foreground' : 'font-medium text-foreground'}>
          {vazia ? instrucao : `Selecionado: ${resumoDaSelecao(itens)}`}
        </p>
        {children}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {!vazia && (
          <button
            type="button"
            onClick={onLimpar}
            className={`min-h-11 cursor-pointer rounded-pill px-4 text-sm font-medium text-primary transition-colors hover:bg-foreground/5 ${FOCO}`}
          >
            Limpar seleção
          </button>
        )}
        <button
          type="button"
          disabled={vazia}
          onClick={onAgir}
          className={`min-h-11 cursor-pointer rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 ${FOCO}`}
        >
          {acao}
        </button>
      </div>
    </section>
  );
}
