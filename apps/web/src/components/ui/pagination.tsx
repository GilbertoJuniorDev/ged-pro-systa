import { useEffect } from 'react';

interface Props {
  total: number;
  page: number;
  limit: number;
  onPageChange: (page: number) => void;
  itemLabel: readonly [singular: string, plural: string];
}

export function Pagination({ total, page, limit, onPageChange, itemLabel }: Props) {
  const totalPages = Math.max(1, Math.ceil(total / limit));

  // Página que já não existe (último item dela excluído, ou endereço antigo): vai para a última.
  const isBeyondLast = total > 0 && page > totalPages;
  useEffect(() => {
    if (isBeyondLast) onPageChange(totalPages);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPageChange muda a cada render
  }, [isBeyondLast, totalPages]);

  if (total === 0) return null;

  const label = total === 1 ? itemLabel[0] : itemLabel[1];

  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        {total} {label} · Página {page} de {totalPages}
      </span>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="min-h-11 cursor-pointer rounded-pill border border-border px-4 text-sm text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          Anterior
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="min-h-11 cursor-pointer rounded-pill border border-border px-4 text-sm text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          Próxima
        </button>
      </div>
    </div>
  );
}
