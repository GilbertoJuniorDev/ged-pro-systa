'use client';

import type { ClasseDto } from '@/types';
import { cn } from '@/lib/utils';
import { montarArvore } from './arvore-classes';

interface Props {
  readonly classes: readonly ClasseDto[];
  readonly selecionadaId: string | null;
  readonly onSelecionar: (id: string) => void;
}

export function ClasseTree({ classes, selecionadaId, onSelecionar }: Props) {
  const arvore = montarArvore(classes);

  return (
    <ul aria-label="Plano de Classificação" className="space-y-0.5">
      {arvore.map(({ classe, nivel }) => (
        <li key={classe.id}>
          <button
            type="button"
            onClick={() => onSelecionar(classe.id)}
            aria-current={classe.id === selecionadaId ? 'true' : undefined}
            style={{ paddingLeft: `${0.75 + nivel * 1.25}rem` }}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-lg py-2 pr-3 text-left text-sm transition-colors',
              classe.id === selecionadaId
                ? 'bg-primary-soft text-primary'
                : 'text-foreground hover:bg-foreground/5',
              !classe.isActive && 'opacity-60',
            )}
          >
            <span className="truncate">
              {classe.codigo} — {classe.nome}
            </span>
            {classe.departamentoIds.length > 0 && (
              <span className="shrink-0 rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ring-info/40 text-info">
                Restrita
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
