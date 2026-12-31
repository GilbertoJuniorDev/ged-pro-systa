import { useId, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { ActionMenu } from './action-menu';
import { Checkbox } from './checkbox';
import type { ListColumn, ListTableProps } from './list-table';

const OPENER =
  'cursor-pointer rounded-sm text-left font-medium text-foreground transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
const INTERACTIVE = 'a, button, input, label, [popover]';

const CARD = 'max-md:rounded-card max-md:border max-md:border-border max-md:bg-surface max-md:p-4';

/**
 * Coluna de ações: presa à direita, à vista mesmo quando a lista é mais larga que a tela, com uma
 * sombra enquanto esconde colunas. É um `before` porque `box-shadow` não vale em célula de tabela
 * com bordas unidas.
 */
export const PINNED =
  'md:sticky md:right-0 md:z-1 md:bg-surface md:before:pointer-events-none md:before:absolute md:before:inset-y-0 md:before:right-full md:before:w-3 md:before:bg-linear-to-l md:before:from-foreground/25 md:before:to-transparent md:before:opacity-0 md:group-data-[mais-colunas=true]/moldura:before:opacity-100';

/** O tom do cabeçalho por cima do fundo sólido. Fora de `cn`, que o trocaria pelo fundo. */
export const PINNED_TINT = 'md:bg-linear-to-r md:from-foreground/5 md:to-foreground/5';

const ALIGN = { center: 'md:text-center', right: 'md:text-right' } as const;

/**
 * A linha inteira abre, mas quem abre é sempre o botão ou link do primeiro campo: assim ele já
 * tem o foco, a janela o devolve para lá, e Ctrl+clique segue valendo num link.
 */
function openFromRow(event: MouseEvent<HTMLTableRowElement>): void {
  const { target, currentTarget, ctrlKey, metaKey, shiftKey } = event;
  if (!(target instanceof Element) || target.closest(INTERACTIVE)) return;
  if (window.getSelection()?.isCollapsed === false) return; // selecionando texto para copiar
  const opener = currentTarget.querySelector<HTMLElement>('[data-row-opener]');
  opener?.focus({ preventScroll: true });
  opener?.dispatchEvent(
    new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }),
  );
}

interface CellProps {
  readonly column: Pick<ListColumn<never>, 'header' | 'align' | 'className'>;
  readonly isTitle: boolean;
  readonly children: ReactNode;
}

/** Célula na tabela; no cartão, o campo com o nome ao lado do valor (o primeiro, acima). */
function Cell({ column, isTitle, children }: CellProps) {
  return (
    <td
      role="cell"
      className={cn(
        'md:px-3 md:py-3 lg:px-4', // entre 768 e 1023 px a folga menor deixa caber mais colunas
        column.align && ALIGN[column.align],
        isTitle
          ? 'max-md:block max-md:min-w-0 max-md:pb-1'
          : 'max-md:col-span-full max-md:grid max-md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-md:gap-3 max-md:py-1.5',
      )}
    >
      <span className="text-xs leading-5 font-medium text-muted-foreground md:hidden">{column.header}</span>
      <div
        className={cn(
          'max-md:min-w-0 max-md:wrap-anywhere',
          isTitle ? 'font-medium text-foreground' : 'text-muted-foreground',
          column.className,
        )}
      >
        {children}
      </div>
    </td>
  );
}

interface RowProps<T> extends Pick<ListTableProps<T>, 'rowHref' | 'onRowOpen' | 'actions'> {
  readonly id: string;
  readonly row: T;
  readonly columns: readonly ListColumn<T>[];
  readonly label: string;
  readonly isHighlighted: boolean;
  readonly selection?: {
    readonly isSelected: boolean;
    readonly onToggle: () => void;
    readonly disabledReason: string | undefined;
  };
}

export function ListTableRow<T>({
  id,
  row,
  columns,
  label,
  isHighlighted,
  selection,
  rowHref,
  onRowOpen,
  actions,
}: RowProps<T>) {
  const reasonId = useId();
  const disabledReason = selection?.disabledReason;
  const isLocked = disabledReason !== undefined && !selection?.isSelected;
  const href = rowHref?.(row);
  const opens = href !== undefined || onRowOpen !== undefined;

  function renderTitle(content: ReactNode): ReactNode {
    if (href !== undefined) {
      return (
        <Link href={href} data-row-opener className={OPENER}>
          {content}
        </Link>
      );
    }
    if (!onRowOpen) return content;
    return (
      <button type="button" data-row-opener onClick={() => onRowOpen(row)} className={OPENER}>
        {content}
      </button>
    );
  }

  return (
    <tr
      role="row"
      data-row-id={id}
      onClick={opens ? openFromRow : undefined}
      className={cn(
        CARD,
        'group/linha transition-colors max-md:grid max-md:items-start max-md:gap-x-3 md:hover:bg-foreground/5',
        selection ? 'max-md:grid-cols-[auto_minmax(0,1fr)_auto]' : 'max-md:grid-cols-[minmax(0,1fr)_auto]',
        opens && 'cursor-pointer',
        isHighlighted &&
          'max-md:border-l-4 max-md:border-l-warning max-md:pl-[13px] md:[&>td:first-child]:inset-shadow-[4px_0_0_0] md:[&>td:first-child]:inset-shadow-warning',
      )}
    >
      {selection && (
        <td role="cell" className="max-md:-mt-2 max-md:-ml-3 md:w-11 md:pl-1">
          <label
            className={cn(
              'group flex size-11 items-center justify-center',
              isLocked ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
          >
            <Checkbox
              aria-label={`Selecionar ${label}`}
              aria-describedby={disabledReason !== undefined ? reasonId : undefined}
              checked={selection.isSelected}
              disabled={isLocked}
              onChange={selection.onToggle}
            />
          </label>
        </td>
      )}
      {columns.map((column, index) => {
        const note = column.note?.(row);
        return (
          <Cell key={column.header} column={column} isTitle={index === 0}>
            {index === 0 ? renderTitle(column.cell(row)) : column.cell(row)}
            {note && <div className="mt-1">{note}</div>}
            {index === 0 && disabledReason !== undefined && (
              <p id={reasonId} className="mt-1 text-xs font-normal text-muted-foreground">
                {disabledReason}
              </p>
            )}
          </Cell>
        );
      })}
      {actions && (
        // Última no DOM, como na tabela; no cartão, no canto de cima.
        <td
          role="cell"
          data-row-actions
          className={cn(
            PINNED,
            'text-right max-md:col-start-[-2] max-md:row-start-1 max-md:-mt-2 max-md:-mr-2 md:px-3 md:py-1 lg:px-4',
            // O realce da linha, por cima do fundo sólido.
            'md:group-hover/linha:bg-linear-to-r md:from-foreground/5 md:to-foreground/5',
          )}
        >
          <ActionMenu target={label} actions={actions(row)} />
        </td>
      )}
    </tr>
  );
}

/** Linha de espera com a mesma forma da linha real, para a lista não saltar ao chegar. */
export function ListTableSkeletonRow<T>({
  columns,
  hasSelection,
  hasActions,
}: {
  readonly columns: readonly ListColumn<T>[];
  readonly hasSelection: boolean;
  readonly hasActions: boolean;
}) {
  return (
    <tr aria-hidden="true" className={cn(CARD, 'max-md:block')}>
      {hasSelection && <td className="max-md:hidden" />}
      {columns.map((column, index) => (
        <Cell key={column.header} column={column} isTitle={index === 0}>
          <span className="inline-block h-4 w-2/3 animate-pulse rounded bg-border align-middle" />
        </Cell>
      ))}
      {hasActions && <td className={cn(PINNED, 'max-md:hidden md:h-13')} />}
    </tr>
  );
}
