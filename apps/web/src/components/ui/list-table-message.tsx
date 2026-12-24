import { CircleAlert } from 'lucide-react';
import { EmptyState, type EmptyStateProps } from './empty-state';

interface ListTableMessageProps {
  /** Vale mais que `empty`. */
  readonly error?: string | false;
  readonly empty: EmptyStateProps;
  readonly colSpan: number;
}

/** A linha única de uma lista sem o que mostrar: vazia ou com erro. */
export function ListTableMessage({ error, empty, colSpan }: ListTableMessageProps) {
  return (
    <tr role="row" className="max-md:block max-md:rounded-card max-md:border max-md:border-border max-md:bg-surface">
      <td
        role="cell"
        colSpan={colSpan}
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
