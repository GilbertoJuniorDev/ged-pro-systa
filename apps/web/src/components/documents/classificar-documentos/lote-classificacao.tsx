'use client';

import { useState } from 'react';
import { ClasseField } from '@/components/documents/classe-field';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';

interface Props {
  readonly quantidade: number;
  // Departamento comum aos itens selecionados: filtra as Classes disponíveis.
  readonly departamentoComum: string | undefined;
  // Há Documento sem departamento na seleção: o lote precisa informar um.
  readonly precisaDepartamento: boolean;
  readonly departamentoOptions: readonly ComboboxOption[];
  readonly departamentoId: string;
  readonly onDepartamentoChange: (departamentoId: string) => void;
  readonly isPending: boolean;
  readonly onClassificar: (classeId: string) => void;
}

function rotuloBotao(quantidade: number): string {
  if (quantidade === 0) return 'Classificar selecionados';
  return quantidade === 1 ? 'Classificar 1 selecionado' : `Classificar ${quantidade} selecionados`;
}

/** Barra do lote: Classe (e departamento, se preciso) aplicada a todos os itens selecionados. */
export function LoteClassificacao({
  quantidade,
  departamentoComum,
  precisaDepartamento,
  departamentoOptions,
  departamentoId,
  onDepartamentoChange,
  isPending,
  onClassificar,
}: Props) {
  const [classeId, setClasseId] = useState('');
  const podeClassificar =
    quantidade > 0 && classeId !== '' && (!precisaDepartamento || departamentoId !== '') && !isPending;

  return (
    <div className="grid grid-cols-1 items-end gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-3">
      {precisaDepartamento && (
        <div>
          <label className="mb-1 block text-sm text-muted-foreground" htmlFor="lote-departamento">
            Departamento
          </label>
          <Combobox
            id="lote-departamento"
            value={departamentoId}
            onValueChange={onDepartamentoChange}
            options={departamentoOptions}
            placeholder="Selecione o departamento"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Para os documentos ainda sem departamento.
          </p>
        </div>
      )}
      <ClasseField
        id="lote-classe"
        departamentoId={departamentoComum}
        value={classeId}
        onChange={setClasseId}
        hint="Só aparecem as Classes disponíveis a todos os itens selecionados."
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
