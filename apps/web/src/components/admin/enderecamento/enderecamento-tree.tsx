'use client';

import type { EnderecamentoDto } from '@/types';
import { cn } from '@/lib/utils';
import { montarArvoreEnderecamento, NIVEL_ENDERECAMENTO_LABEL } from '@/lib/enderecamento';

interface Props {
  readonly locais: readonly EnderecamentoDto[];
  readonly selecionadoId: string | null;
  readonly onSelecionar: (id: string) => void;
}

export function EnderecamentoTree({ locais, selecionadoId, onSelecionar }: Props) {
  return (
    <ul aria-label="Endereçamento" className="space-y-0.5">
      {montarArvoreEnderecamento(locais).map(({ local, profundidade }) => (
        <li key={local.id}>
          <button
            type="button"
            onClick={() => onSelecionar(local.id)}
            aria-current={local.id === selecionadoId ? 'true' : undefined}
            style={{ paddingLeft: `${0.75 + profundidade * 1.25}rem` }}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-lg py-2 pr-3 text-left text-sm transition-colors',
              local.id === selecionadoId
                ? 'bg-primary-soft text-primary'
                : 'text-foreground hover:bg-foreground/5',
            )}
          >
            <span className="truncate">{local.nome}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {NIVEL_ENDERECAMENTO_LABEL[local.nivel]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
