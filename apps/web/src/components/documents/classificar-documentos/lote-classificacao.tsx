'use client';

import { useState, type ReactNode } from 'react';
import { useDepartmentName } from '@/hooks/use-active-department';
import { ClasseField } from '@/components/documents/classe-field';
import { quantos } from '@/lib/quantos';

interface Props {
  readonly quantidade: number;
  // Departamento ativo: filtra as Classes e recebe os Documentos sem departamento.
  readonly departamentoId: string | undefined;
  /** Quantos dos selecionados são Documentos sem departamento. */
  readonly semDepartamento: number;
  /** Passou do limite de itens da API. */
  readonly limiteExcedido: string | false;
  readonly isPending: boolean;
  readonly onClassificar: (classeId: string) => void;
  /** A falha do último envio. */
  readonly falha?: ReactNode;
}

function rotuloBotao(quantidade: number): string {
  if (quantidade === 0) return 'Classificar selecionados';
  return `Classificar ${quantos(quantidade, 'selecionado', 'selecionados')}`;
}

/** Barra do lote: Classe aplicada a todos os itens selecionados. */
export function LoteClassificacao({
  quantidade,
  departamentoId,
  semDepartamento,
  limiteExcedido,
  isPending,
  onClassificar,
  falha,
}: Props) {
  const nomeDepartamento = useDepartmentName();
  const [classeId, setClasseId] = useState('');
  const podeClassificar = quantidade > 0 && classeId !== '' && !isPending && !limiteExcedido;

  return (
    <section
      aria-label="Classificar em lote"
      className="grid grid-cols-1 items-start gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-2"
    >
      <ClasseField
        id="lote-classe"
        departamentoId={departamentoId}
        value={classeId}
        onChange={setClasseId}
        disabled={isPending}
        hint="Só aparecem as Classes disponíveis ao departamento."
      />
      <button
        type="button"
        disabled={!podeClassificar}
        onClick={() => onClassificar(classeId)}
        className="min-h-11 cursor-pointer rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50 sm:mt-6"
      >
        {isPending ? 'Classificando…' : rotuloBotao(quantidade)}
      </button>
      {semDepartamento > 0 && (
        <p role="status" className="text-sm text-muted-foreground sm:col-span-2">
          {semDepartamento === 1
            ? '1 documento sem departamento vai'
            : `${semDepartamento} documentos sem departamento vão`}{' '}
          para {nomeDepartamento(departamentoId ?? null) ?? '—'}, o Departamento ativo.
        </p>
      )}
      {limiteExcedido && (
        <p role="status" className="text-sm text-danger sm:col-span-2">
          {limiteExcedido}
        </p>
      )}
      {falha}
    </section>
  );
}
