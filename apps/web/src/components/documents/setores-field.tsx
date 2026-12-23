'use client';

import { useAuth } from '@/hooks/use-auth';
import { useDepartments } from '@/hooks/use-departments';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { MultiCombobox } from '@/components/ui/multi-combobox';

interface Props {
  /** O departamento dono, que já tem acesso. */
  readonly departamentoId: string | undefined;
  readonly values: readonly string[];
  readonly onChange: (departamentoIds: string[]) => void;
}

/**
 * Setores adicionais com acesso ao Arquivo. Só administradores leem todos os departamentos: os já
 * liberados que a pessoa não vê são contados e continuam liberados.
 */
export function SetoresField({ departamentoId, values, onChange }: Props) {
  const { user } = useAuth();
  const isAdmin = isFullAccessRole(user?.role);
  const { data: todos, isFetching } = useDepartments(isAdmin);
  const conhecidos = todos ?? user?.departamentos ?? [];
  const ocultos = values.filter((id) => !conhecidos.some((d) => d.id === id));

  return (
    <div>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor="arquivo-setores">
        Setores adicionais com acesso
      </label>
      <MultiCombobox
        id="arquivo-setores"
        values={values}
        onValuesChange={(ids) => onChange([...ids, ...ocultos.filter((id) => !ids.includes(id))])}
        options={conhecidos.filter((d) => d.id !== departamentoId).map((d) => ({ value: d.id, label: d.nome }))}
        placeholder="Nenhum setor adicional"
      />
      {ocultos.length > 0 && !isFetching && (
        <p className="mt-1 text-xs text-muted-foreground">
          {ocultos.length === 1
            ? 'Mais 1 setor a que você não tem acesso continua liberado.'
            : `Mais ${ocultos.length} setores a que você não tem acesso continuam liberados.`}
        </p>
      )}
    </div>
  );
}
