'use client';

import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MenuAction } from './action-menu';
import { Checkbox } from './checkbox';
import { EmptyState, type EmptyStateProps } from './empty-state';
import { ListTableRow, ListTableSkeletonRow, PINNED, PINNED_TINT } from './list-table-row';
import { useMoreColumns } from './use-more-columns';
import { useRowFocus } from './use-row-focus';

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;
const HEADER = 'px-4 py-3 text-xs font-medium tracking-wider text-muted-foreground uppercase';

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
  const selectedIds = new Set(selection?.selected);
  const selectableIds = visibleRows.filter((row) => !selection?.disabledReason?.(row)).map(rowKey);
  const isAnySelected = pageIds.some((id) => selectedIds.has(id));
  const isPageSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));

  function toggle(ids: readonly string[], shouldSelect: boolean): void {
    if (!selection) return;
    const others = selection.selected.filter((id) => !ids.includes(id));
    selection.onChange(shouldSelect ? [...others, ...ids] : others);
  }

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
        <tr role="row" className="max-md:block max-md:rounded-card max-md:border max-md:border-border max-md:bg-surface">
          <td
            role="cell"
            colSpan={columns.length + (selection ? 1 : 0) + (actions ? 1 : 0)}
            className="px-4 max-md:block"
          >
            {error ? (
              <div role="alert" className="flex flex-col items-center gap-2 py-10 text-center text-danger">
                <CircleAlert className="size-8" strokeWidth={1.5} aria-hidden="true" />
                <p>{error}</p>
              </div>
            ) : (
              <EmptyState {...empty} />
            )}
          </td>
        </tr>
      );
    }
    return visibleRows.map((row) => {
      const id = rowKey(row);
      const isSelected = selectedIds.has(id);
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
              onToggle: () => toggle([id], !isSelected),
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
        {/* No cartão cada valor traz o nome do campo; do cabeçalho sobra só "selecionar todos". */}
        <thead
          role="rowgroup"
          className={pageIds.length > 0 && selection ? 'max-md:block' : 'max-md:hidden'}
        >
          <tr role="row" className="max-md:block md:border-b md:border-border md:bg-foreground/5">
            {selection && (
              <th role="columnheader" scope="col" className="text-left font-medium max-md:block md:w-11 md:pl-1">
                <label className="group flex min-h-11 cursor-pointer items-center gap-2 max-md:px-4 md:w-11 md:justify-center">
                  <Checkbox
                    checked={isPageSelected}
                    indeterminate={isAnySelected && !isPageSelected}
                    disabled={selectableIds.length === 0}
                    onChange={() => (isPageSelected ? toggle(pageIds, false) : toggle(selectableIds, true))}
                  />
                  <span className="text-muted-foreground md:sr-only">{selection.allLabel}</span>
                </label>
              </th>
            )}
            {columns.map(({ header, align }) => (
              <th
                key={header}
                role="columnheader"
                scope="col"
                className={cn(
                  HEADER,
                  'max-md:hidden',
                  align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left',
                )}
              >
                {header}
              </th>
            ))}
            {actions && (
              <th role="columnheader" scope="col" className={`${HEADER} ${PINNED} ${PINNED_TINT} text-right max-md:hidden`}>
                Ações
              </th>
            )}
          </tr>
        </thead>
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
