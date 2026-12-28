'use client';

import { useActiveDepartment } from '@/hooks/use-active-department';
import { useAllDepartments } from '@/hooks/use-departments';
import { MultiCombobox } from '@/components/ui/multi-combobox';

interface Props {
  /** O departamento dono, que já tem acesso. */
  readonly departamentoId: string | undefined;
  readonly values: readonly string[];
  readonly onChange: (departamentoIds: string[]) => void;
}

/**
 * Setores adicionais com acesso ao Arquivo. Nem todos podem listar todos os departamentos: os já
 * liberados que a pessoa não vê são contados e continuam liberados.
 */
export function SetoresField({ departamentoId, values, onChange }: Props) {
  const { departments } = useActiveDepartment();
  const { data: todos, isFetching } = useAllDepartments();
  const conhecidos = todos ?? departments;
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
