import { useActiveDepartment } from '@/hooks/use-active-department';

/** Departamento de um novo cadastro: sempre o Departamento ativo, que só troca pela Tarja. */
export function DepartamentoField({ label = 'Departamento' }: { label?: string }) {
  const { department } = useActiveDepartment();

  return (
    <div>
      <p className="mb-1 text-sm text-muted-foreground">{label}</p>
      <p className="break-words rounded-lg border border-border bg-foreground/5 px-3 py-2 text-sm text-foreground">
        {department?.nome ?? '—'}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">É o Departamento ativo, no topo da tela.</p>
    </div>
  );
}
