'use client';

import { useState } from 'react';
import { useDepartmentName } from '@/hooks/use-active-department';
import { ClasseField } from '@/components/documents/classe-field';

interface Props {
  readonly quantidade: number;
  // Departamento ativo: filtra as Classes e recebe os Documentos sem departamento.
  readonly departamentoId: string | undefined;
  /** Quantos dos selecionados são Documentos sem departamento. */
  readonly semDepartamento: number;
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
  semDepartamento,
  isPending,
  onClassificar,
}: Props) {
  const nomeDepartamento = useDepartmentName();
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
      {semDepartamento > 0 && (
        <p role="status" className="text-sm text-muted-foreground sm:col-span-2">
          {semDepartamento === 1
            ? '1 documento sem departamento vai'
            : `${semDepartamento} documentos sem departamento vão`}{' '}
          para {nomeDepartamento(departamentoId ?? null)}, o Departamento ativo.
        </p>
      )}
    </div>
  );
}
