import type { ListSelection } from './list-table';

interface PageSelectionInput<T> {
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly selection: ListSelection<T> | undefined;
}

/** A seleção vista de uma página: marcar uma linha ou a página inteira preserva as outras páginas. */
export function pageSelection<T>({ rows, rowKey, selection }: PageSelectionInput<T>) {
  const selectedIds = new Set(selection?.selected);
  const pageIds = rows.map(rowKey);
  const selectableIds = rows.filter((row) => !selection?.disabledReason?.(row)).map(rowKey);
  const isAllSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));

  function set(ids: readonly string[], shouldSelect: boolean): void {
    if (!selection) return;
    const others = selection.selected.filter((id) => !ids.includes(id));
    selection.onChange(shouldSelect ? [...others, ...ids] : others);
  }

  return {
    isAllSelected,
    isAnySelected: pageIds.some((id) => selectedIds.has(id)),
    hasSelectable: selectableIds.length > 0,
    isSelected: (id: string) => selectedIds.has(id),
    toggle: (id: string) => set([id], !selectedIds.has(id)),
    toggleAll: () => (isAllSelected ? set(pageIds, false) : set(selectableIds, true)),
  };
}
