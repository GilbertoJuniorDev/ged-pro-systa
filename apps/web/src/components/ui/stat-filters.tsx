import Link from 'next/link';
import { cn } from '@/lib/utils';

export interface StatFilter {
  readonly label: string;
  /** Total geral, vindo da API; `undefined` enquanto carrega. */
  readonly value: number | undefined;
  /** O que o número conta, em poucas palavras. */
  readonly hint: string;
  /** Endereço da lista filtrada por ele; no que está ativo, o endereço que tira o filtro. */
  readonly href: string;
  readonly isActive: boolean;
  readonly tone?: 'success' | 'danger' | 'warning';
}

interface Props {
  /** Nome acessível do grupo. */
  readonly label: string;
  readonly items: readonly StatFilter[];
  readonly isError?: boolean;
  /** Com filtros ligados, diz o que os números passam a contar. */
  readonly note?: string | false;
}

const TONE = { success: 'text-success', danger: 'text-danger', warning: 'text-warning' } as const;

/** Indicadores de uma lista. Cada um é um link que a filtra, e o número é o total dessa lista. */
export function StatFilters({ label, items, isError = false, note }: Props) {
  return (
    <section aria-label={label} className="mb-6">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(({ label: name, value, hint, href, isActive, tone }) => (
          <li key={name}>
            <Link
              href={href}
              scroll={false}
              aria-current={isActive ? 'true' : undefined}
              className={cn(
                'block h-full rounded-card border glass px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-muted-foreground',
              )}
            >
              <span className="block text-xs font-medium tracking-wider text-muted-foreground uppercase">
                {name}
              </span>
              <span
                className={cn(
                  'mt-1 block text-2xl font-bold tabular-nums',
                  tone ? TONE[tone] : 'text-foreground',
                )}
              >
                {isError ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">não carregado</span>
                  </>
                ) : value === undefined ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-block h-6 w-12 animate-pulse rounded bg-border align-middle"
                    />
                    <span className="sr-only">carregando</span>
                  </>
                ) : (
                  value.toLocaleString('pt-BR')
                )}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
            </Link>
          </li>
        ))}
      </ul>
      {isError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          Erro ao carregar os totais.
        </p>
      )}
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}
