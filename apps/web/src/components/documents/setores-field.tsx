'use client';

import { useDepartmentName } from '@/hooks/use-active-department';
import { useDepartamentosParaCompartilhar } from '@/hooks/use-arquivos';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { ReadOnlyField } from '@/components/ui/read-only-field';

const LABEL = 'Setores adicionais com acesso';

interface Props {
  /** O departamento dono, que já tem acesso. */
  readonly departamentoId: string | undefined;
  readonly values: readonly string[];
  readonly onChange: (departamentoIds: string[]) => void;
}

/** Setores adicionais com acesso ao Arquivo. Os já liberados e desativados são contados e continuam. */
export function SetoresField({ departamentoId, values, onChange }: Props) {
  const { data: departamentos } = useDepartamentosParaCompartilhar();
  // Enquanto carregam, os já liberados não são tomados por desativados.
  const ocultos = departamentos ? values.filter((id) => !departamentos.some((d) => d.id === id)) : [];

  return (
    <div>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor="arquivo-setores">
        {LABEL}
      </label>
      <MultiCombobox
        id="arquivo-setores"
        values={values.filter((id) => !ocultos.includes(id))}
        onValuesChange={(ids) => onChange([...ids, ...ocultos])}
        options={(departamentos ?? [])
          .filter((d) => d.id !== departamentoId)
          .map((d) => ({ value: d.id, label: d.nome }))}
        disabled={!departamentos}
        placeholder="Nenhum setor adicional"
      />
      {ocultos.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {ocultos.length === 1
            ? 'Mais 1 setor desativado continua liberado.'
            : `Mais ${ocultos.length} setores desativados continuam liberados.`}
        </p>
      )}
    </div>
  );
}

/** Os mesmos, para quem não pode mudá-los. */
export function SetoresSomenteLeitura({ values }: Pick<Props, 'values'>) {
  const nomeDepartamento = useDepartmentName();
  const nomes = values.flatMap((id) => nomeDepartamento(id) ?? []);
  const outros = values.length - nomes.length;
  const partes = [...nomes, ...(outros > 0 ? [`${outros} a que você não tem acesso`] : [])];

  return (
    <ReadOnlyField
      label={LABEL}
      value={partes.join(', ') || 'Nenhum setor adicional'}
      hint="Só quem gerencia os arquivos do departamento dono pode mudá-los."
    />
  );
}
