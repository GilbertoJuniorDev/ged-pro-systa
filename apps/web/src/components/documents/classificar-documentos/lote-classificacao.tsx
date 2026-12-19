'use client';

import { useState } from 'react';
import { ClasseField } from '@/components/documents/classe-field';

interface Props {
  readonly quantidade: number;
  // Departamento de todos os itens da fila: filtra as Classes disponíveis.
  readonly departamentoId: string | undefined;
  readonly isPending: boolean;
  readonly onClassificar: (classeId: string) => void;
}

function rotuloBotao(quantidade: number): string {
  if (quantidade === 0) return 'Classificar selecionados';
  return quantidade === 1 ? 'Classificar 1 selecionado' : `Classificar ${quantidade} selecionados`;
}

/** Barra do lote: Classe aplicada a todos os itens selecionados. */
export function LoteClassificacao({
  quantidade,
  departamentoId,
  isPending,
  onClassificar,
}: Props) {
  const [classeId, setClasseId] = useState('');
  const podeClassificar = quantidade > 0 && classeId !== '' && !isPending;

  return (
    <div className="grid grid-cols-1 items-end gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2">
      <ClasseField
        id="lote-classe"
        departamentoId={departamentoId}
        value={classeId}
        onChange={setClasseId}
        hint="Só aparecem as Classes disponíveis ao departamento."
      />
      <button
        type="button"
        disabled={!podeClassificar}
        onClick={() => onClassificar(classeId)}
        className="rounded-pill bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
      >
        {isPending ? 'Classificando…' : rotuloBotao(quantidade)}
      </button>
    </div>
  );
}
