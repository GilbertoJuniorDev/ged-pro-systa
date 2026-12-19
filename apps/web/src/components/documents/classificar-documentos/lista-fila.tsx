'use client';

import type { ReactNode } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';

export interface ItemFila {
  readonly id: string;
  readonly nome: string;
  readonly departamento: ReactNode;
  readonly detalhe: string;
}

interface Props {
  readonly titulo: string;
  readonly rotuloTodos: string;
  readonly vazio: string;
  readonly colunaDetalhe: string;
  readonly itemLabel: readonly [singular: string, plural: string];
  readonly itens: readonly ItemFila[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly isLoading: boolean;
  readonly selecionados: readonly string[];
  readonly onSelecionar: (ids: readonly string[]) => void;
  readonly onPageChange: (page: number) => void;
}

/** Uma lista da fila Classificar documentos, com seleção para o lote. */
export function ListaFila({
  titulo,
  rotuloTodos,
  vazio,
  colunaDetalhe,
  itemLabel,
  itens,
  total,
  page,
  limit,
  isLoading,
  selecionados,
  onSelecionar,
  onPageChange,
}: Props) {
  const idsDaPagina = itens.map((i) => i.id);
  const todosMarcados = idsDaPagina.length > 0 && idsDaPagina.every((id) => selecionados.includes(id));
  const algumMarcado = idsDaPagina.some((id) => selecionados.includes(id));

  function alternar(id: string) {
    onSelecionar(
      selecionados.includes(id) ? selecionados.filter((s) => s !== id) : [...selecionados, id],
    );
  }

  function alternarTodos() {
    onSelecionar(
      todosMarcados
        ? selecionados.filter((s) => !idsDaPagina.includes(s))
        : [...new Set([...selecionados, ...idsDaPagina])],
    );
  }

  return (
    <section aria-label={titulo} className="rounded-xl border border-border bg-surface">
      <h3 className="px-4 pt-4 pb-2 font-semibold text-foreground">{titulo}</h3>
      {!isLoading && itens.length === 0 ? (
        <EmptyState title={vazio} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="w-10 px-4 py-2">
                  <Checkbox
                    aria-label={rotuloTodos}
                    checked={todosMarcados}
                    indeterminate={algumMarcado && !todosMarcados}
                    onChange={alternarTodos}
                  />
                </th>
                <th className="px-4 py-2 font-medium">Nome</th>
                <th className="px-4 py-2 font-medium">Departamento</th>
                <th className="px-4 py-2 font-medium">{colunaDetalhe}</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item) => (
                <tr key={item.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2">
                    <Checkbox
                      aria-label={`Selecionar ${item.nome}`}
                      checked={selecionados.includes(item.id)}
                      onChange={() => alternar(item.id)}
                    />
                  </td>
                  <td className="px-4 py-2 text-foreground">{item.nome}</td>
                  <td className="px-4 py-2 text-muted-foreground">{item.departamento}</td>
                  <td className="px-4 py-2 text-muted-foreground tabular-nums">{item.detalhe}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="px-4 pb-3">
        <Pagination
          total={total}
          page={page}
          limit={limit}
          onPageChange={onPageChange}
          itemLabel={itemLabel}
        />
      </div>
    </section>
  );
}
