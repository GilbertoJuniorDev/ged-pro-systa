import { cn } from '@/lib/utils';

export interface BarListRow {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  /** Fora das categorias ("Sem Classe"): barra neutra, no fim. */
  readonly neutral?: boolean;
}

interface BarListProps {
  readonly label: string;
  readonly rows: readonly BarListRow[];
}

/**
 * Barras horizontais em HTML: rótulo e valor são texto de verdade, que quebra linha e o leitor de
 * tela lê. A barra só reforça a grandeza, então todas têm a mesma cor, a primária da Paleta, legível
 * em qualquer uma (contraste provado em `theme.spec.ts`).
 */
export function BarList({ label, rows }: BarListProps) {
  const maior = Math.max(1, ...rows.map((row) => row.value));

  return (
    <ul aria-label={label} className="flex flex-col gap-4">
      {rows.map(({ key, label: nome, value, neutral = false }) => (
        <li key={key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-4 text-sm">
            <span className="min-w-0 break-words text-muted-foreground">{nome}</span>
            <span className="shrink-0 font-semibold text-foreground tabular-nums">
              {value.toLocaleString('pt-BR')}
            </span>
          </div>
          <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-pill bg-foreground/10">
            {value > 0 && (
              <div
                className={cn(
                  'h-full min-w-1 rounded-pill forced-color-adjust-none',
                  neutral ? 'bg-muted-foreground' : 'bg-primary',
                )}
                style={{ width: `${(value / maior) * 100}%` }}
              />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
