import type { FormEvent } from 'react';
import type { AuditLogFilters as Filters } from '@/hooks/use-audit-logs';

interface Props {
  readonly onChange: (filters: Pick<Filters, 'usuarioId' | 'acao' | 'entidade'>) => void;
}

/** A API procura pelos códigos gravados, que a janela de cada registro mostra. */
const CAMPOS = [
  { name: 'usuarioId', label: 'ID do usuário', placeholder: undefined },
  { name: 'acao', label: 'Código da ação', placeholder: 'Ex.: CRIAR_DOSSIE' },
  { name: 'entidade', label: 'Código do tipo de item', placeholder: 'Ex.: Document' },
] as const;

export function AuditLogFilters({ onChange }: Props) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dados = new FormData(event.currentTarget);
    const ler = (campo: string) => String(dados.get(campo) ?? '').trim() || undefined;
    onChange({ usuarioId: ler('usuarioId'), acao: ler('acao'), entidade: ler('entidade') });
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-end gap-3">
        {CAMPOS.map(({ name, label, placeholder }) => (
          <label key={name} className="text-sm text-muted-foreground max-sm:w-full sm:w-52">
            {label}
            <input
              name={name}
              placeholder={placeholder}
              className="mt-1 block min-h-11 w-full rounded-control border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        ))}
        <button
          type="submit"
          className="min-h-11 cursor-pointer rounded-pill bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Filtrar
        </button>
        <button
          type="reset"
          onClick={() => onChange({})}
          className="min-h-11 cursor-pointer rounded-pill px-4 text-sm text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Limpar
        </button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Abra um registro para ver os códigos e os IDs dele.
      </p>
    </form>
  );
}
