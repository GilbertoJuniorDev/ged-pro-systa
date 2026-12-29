import type { OpcoesDeAcessoDto } from '@ged/types';
import { MultiCombobox } from '@/components/ui/multi-combobox';

interface Props {
  readonly departamentoId: string | null;
  /** Ausentes enquanto carregam. */
  readonly opcoes: OpcoesDeAcessoDto | undefined;
  readonly values: readonly string[];
  readonly onChange: (departamentoIds: string[]) => void;
}

/** Os departamentos, além do dono, que veem e baixam um Documento Restrito. */
export function DepartamentosAdicionaisField({ departamentoId, opcoes, values, onChange }: Props) {
  // Os desativados não são oferecidos, mas os já liberados continuam.
  const ocultos = opcoes ? values.filter((id) => !opcoes.departamentos.some((d) => d.id === id)) : [];

  return (
    <div>
      <label htmlFor="acesso-departamentos" className="mb-1 block text-sm text-muted-foreground">
        Departamentos adicionais com acesso
      </label>
      <MultiCombobox
        id="acesso-departamentos"
        values={values.filter((id) => !ocultos.includes(id))}
        onValuesChange={(ids) => onChange([...ids, ...ocultos])}
        options={(opcoes?.departamentos ?? [])
          .filter(({ id }) => id !== departamentoId)
          .map(({ id, nome }) => ({ value: id, label: nome }))}
        disabled={!opcoes}
        placeholder="Selecionar departamentos"
        searchPlaceholder="Buscar departamento…"
      />
      <p className="mt-1 text-xs text-muted-foreground">
        Eles podem ver e baixar. O departamento do documento sempre tem acesso.
      </p>
      {ocultos.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {ocultos.length === 1
            ? 'Mais 1 departamento desativado continua liberado.'
            : `Mais ${ocultos.length} departamentos desativados continuam liberados.`}
        </p>
      )}
    </div>
  );
}
