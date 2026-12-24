'use client';

import type { ImpedimentoClassificacao, PaginatedResult } from '@/types';
import { ListTable, type ListColumn } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import type { ItemDaFila } from './use-selecao-da-fila';

interface Props<T extends ItemDaFila> {
  readonly titulo: string;
  readonly rotuloTodos: string;
  readonly vazio: string;
  readonly itemLabel: readonly [singular: string, plural: string];
  readonly colunas: readonly ListColumn<T>[];
  /** Por que um item desta lista não pode ser classificado. */
  readonly motivos: Readonly<Record<ImpedimentoClassificacao, string>>;
  /** `undefined` = carregando. */
  readonly pagina: PaginatedResult<T> | undefined;
  readonly isError: boolean;
  readonly selecionados: readonly string[];
  readonly onSelecionar: (ids: readonly string[]) => void;
  readonly onPageChange: (page: number) => void;
  readonly onClassificar: (item: T) => void;
}

function tempoSemClasse(dias: number): string {
  if (dias === 0) return 'desde hoje';
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

/** Uma lista da fila Classificar documentos, com seleção para o lote e ação por item. */
export function ListaFila<T extends ItemDaFila>({
  titulo,
  rotuloTodos,
  vazio,
  itemLabel,
  colunas,
  motivos,
  pagina,
  isError,
  selecionados,
  onSelecionar,
  onPageChange,
  onClassificar,
}: Props<T>) {
  return (
    <section aria-label={titulo}>
      <h3 className="mb-3 text-lg font-semibold text-foreground">{titulo}</h3>
      <ListTable
        label={titulo}
        columns={[
          ...colunas,
          {
            header: 'Sem Classe',
            cell: ({ diasSemClasse }) => tempoSemClasse(diasSemClasse),
            className: 'whitespace-nowrap tabular-nums',
          },
        ]}
        rows={pagina?.data}
        rowKey={({ id }) => id}
        rowLabel={({ nome }) => nome}
        error={isError && 'Erro ao carregar a fila.'}
        empty={{ title: vazio }}
        selection={{
          selected: selecionados,
          onChange: onSelecionar,
          allLabel: rotuloTodos,
          disabledReason: ({ impedimento }) => (impedimento === null ? undefined : motivos[impedimento]),
        }}
        actions={(item) => [
          item.impedimento === null && { label: 'Classificar', onSelect: () => onClassificar(item) },
        ]}
      />
      {pagina && (
        <Pagination
          total={pagina.total}
          page={pagina.page}
          limit={pagina.limit}
          onPageChange={onPageChange}
          itemLabel={itemLabel}
        />
      )}
    </section>
  );
}
