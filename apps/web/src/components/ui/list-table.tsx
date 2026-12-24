'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { MenuAction } from './action-menu';
import type { EmptyStateProps } from './empty-state';
import { ListTableHead } from './list-table-head';
import { ListTableMessage } from './list-table-message';
import { ListTableRow, ListTableSkeletonRow } from './list-table-row';
import { pageSelection } from './page-selection';
import { useMoreColumns } from './use-more-columns';
import { useRowFocus } from './use-row-focus';

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;

export interface ListColumn<T> {
  /** Cabeçalho na tabela e nome do campo no cartão. Único na lista. */
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
  /** Complemento abaixo do valor, fora do link ou botão que abre a linha. */
  readonly note?: (row: T) => ReactNode;
  /** Só na tabela; no cartão todo valor começa na mesma coluna. */
  readonly align?: 'center' | 'right';
  /** Estilo do valor, nunca do nome do campo. */
  readonly className?: string;
}

export interface ListSelection<T> {
  /** Ids (`rowKey`) escolhidos, inclusive os de outras páginas, que são preservados. */
  readonly selected: readonly string[];
  readonly onChange: (selected: readonly string[]) => void;
  /** Nome da caixa que marca a página inteira. */
  readonly allLabel: string;
  /** Por que a linha não pode ser escolhida; aparece nela. Uma já escolhida ainda pode sair. */
  readonly disabledReason?: (row: T) => string | undefined;
}

export interface ListTableProps<T> {
  /** Nome acessível da tabela. */
  readonly label: string;
  /** A primeira é o título do cartão. `false` é ignorado, para colunas condicionais. */
  readonly columns: readonly (ListColumn<T> | false)[];
  /** `undefined` = carregando. */
  readonly rows: readonly T[] | undefined;
  readonly rowKey: (row: T) => string;
  /** Como a linha é chamada no menu de ações e na seleção. */
  readonly rowLabel: (row: T) => string;
  /** Mensagem de erro; vale mais que `rows`. */
  readonly error?: string | false;
  readonly empty: EmptyStateProps;
  /** A linha leva a um endereço. Para abrir uma janela, use `onRowOpen`. */
  readonly rowHref?: (row: T) => string | undefined;
  readonly onRowOpen?: (row: T) => void;
  readonly actions?: (row: T) => readonly (MenuAction | false)[];
  readonly selection?: ListSelection<T>;
  /** Faixa de atenção na linha. É só visual: diga o motivo em texto numa coluna. */
  readonly isHighlighted?: (row: T) => boolean;
}

/**
 * Lista em tabela a partir de 768 px e em cartões abaixo disso. É um elemento só, e o CSS
 * decide a forma. As `role` explícitas mantêm a semântica de tabela quando o `display` muda.
 * Filtros e `Pagination` ficam fora, na tela.
 */
export function ListTable<T>({
  label,
  columns: columnsInput,
  rows,
  rowKey,
  rowLabel,
  error,
  empty,
  rowHref,
  onRowOpen,
  actions,
  selection,
  isHighlighted,
}: ListTableProps<T>) {
  const columns = columnsInput.filter((column): column is ListColumn<T> => column !== false);
  const isLoading = !error && rows === undefined;
  const visibleRows = error ? [] : (rows ?? []);

  const pageIds = visibleRows.map(rowKey);
  const { tableRef, onFocus, onBlur } = useRowFocus(error || !rows ? undefined : pageIds);
  const { frameRef, hasMore } = useMoreColumns();
  const page = pageSelection({ rows: visibleRows, rowKey, selection });

  function renderBody(): ReactNode {
    if (isLoading) {
      return SKELETON_ROWS.map((index) => (
        <ListTableSkeletonRow
          key={index}
          columns={columns}
          hasSelection={selection !== undefined}
          hasActions={actions !== undefined}
        />
      ));
    }
    if (error || visibleRows.length === 0) {
      return (
        <ListTableMessage
          error={error}
          empty={empty}
          colSpan={columns.length + (selection ? 1 : 0) + (actions ? 1 : 0)}
        />
      );
    }
    return visibleRows.map((row) => {
      const id = rowKey(row);
      const isSelected = page.isSelected(id);
      return (
        <ListTableRow
          key={id}
          id={id}
          row={row}
          columns={columns}
          label={rowLabel(row)}
          isHighlighted={isHighlighted?.(row) ?? false}
          selection={
            selection && {
              isSelected,
              onToggle: () => page.toggle(id),
              disabledReason: selection.disabledReason?.(row),
            }
          }
          rowHref={rowHref}
          onRowOpen={onRowOpen}
          actions={actions}
        />
      );
    });
  }

  return (
    // Colunas que não cabem rolam dentro da moldura, com sombra na borda enquanto houver mais.
    <div
      ref={frameRef}
      data-mais-colunas={hasMore}
      className={cn(
        'group/moldura relative isolate md:overflow-x-auto md:rounded-card md:border md:border-border md:bg-surface',
        actions
          ? 'md:scroll-pr-28' // o foco num campo não para embaixo da coluna presa
          : 'md:data-[mais-colunas=true]:inset-shadow-[-14px_0_14px_-14px] md:data-[mais-colunas=true]:inset-shadow-foreground/50',
      )}
    >
      <p role="status" className="sr-only">
        {isLoading && 'Carregando…'}
      </p>
      <table
        ref={tableRef}
        role="table"
        aria-label={label}
        aria-busy={isLoading}
        tabIndex={-1} // recebe o foco quando a última linha sai
        onFocus={onFocus}
        onBlur={onBlur}
        className="w-full text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:block"
      >
        <ListTableHead
          columns={columns}
          hasActions={actions !== undefined}
          selectAll={
            selection && {
              label: selection.allLabel,
              isEmpty: pageIds.length === 0,
              checked: page.isAllSelected,
              indeterminate: page.isAnySelected && !page.isAllSelected,
              disabled: !page.hasSelectable,
              onToggle: page.toggleAll,
            }
          }
        />
        <tbody
          role="rowgroup"
          className="max-md:flex max-md:flex-col max-md:gap-3 md:divide-y md:divide-border"
        >
          {renderBody()}
        </tbody>
      </table>
    </div>
  );
}
