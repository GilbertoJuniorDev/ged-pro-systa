import { cn } from '@/lib/utils';
import { Checkbox } from './checkbox';
import type { ListColumn } from './list-table';
import { PINNED, PINNED_TINT } from './list-table-row';

const HEADER = 'px-3 py-3 lg:px-4 text-xs font-medium tracking-wider text-muted-foreground uppercase';

interface SelectAll {
  readonly label: string;
  /** Sem linhas na página não há o que selecionar no cartão. */
  readonly isEmpty: boolean;
  readonly checked: boolean;
  readonly indeterminate: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}

interface ListTableHeadProps<T> {
  readonly columns: readonly ListColumn<T>[];
  readonly hasActions: boolean;
  readonly selectAll?: SelectAll;
}

/** No cartão cada valor traz o nome do campo; do cabeçalho sobra só "selecionar todos". */
export function ListTableHead<T>({ columns, hasActions, selectAll }: ListTableHeadProps<T>) {
  return (
    <thead
      role="rowgroup"
      className={selectAll && !selectAll.isEmpty ? 'max-md:block' : 'max-md:hidden'}
    >
      <tr role="row" className="max-md:block md:border-b md:border-border md:bg-foreground/5">
        {selectAll && (
          <th role="columnheader" scope="col" className="text-left font-medium max-md:block md:w-11 md:pl-1">
            <label className="group flex min-h-11 cursor-pointer items-center gap-2 max-md:px-4 md:w-11 md:justify-center">
              <Checkbox
                checked={selectAll.checked}
                indeterminate={selectAll.indeterminate}
                disabled={selectAll.disabled}
                onChange={selectAll.onToggle}
              />
              <span className="text-muted-foreground md:sr-only">{selectAll.label}</span>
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
        {hasActions && (
          <th role="columnheader" scope="col" className={`${HEADER} ${PINNED} ${PINNED_TINT} text-right max-md:hidden`}>
            Ações
          </th>
        )}
      </tr>
    </thead>
  );
}
