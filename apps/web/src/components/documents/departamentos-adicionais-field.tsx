import { useId } from 'react';
import { TIPO_DE_ACESSO, type DepartamentoAdicionalDto } from '@ged/types';
import { adicionaisPorExtenso } from '@/lib/departamentos-adicionais';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { TipoDeAcessoEscolha } from './tipo-de-acesso-escolha';

const LABEL = 'Departamentos adicionais com acesso';

interface Props {
  /** O departamento dono, que já tem acesso. */
  readonly departamentoId: string | null | undefined;
  /** Os que se podem escolher; ausentes enquanto carregam. */
  readonly departamentos: readonly { readonly id: string; readonly nome: string }[] | undefined;
  readonly values: readonly DepartamentoAdicionalDto[];
  readonly onChange: (values: DepartamentoAdicionalDto[]) => void;
  /** O que Leitura e Edição permitem neste item. */
  readonly explicacao: string;
}

/** Os departamentos, além do dono, com acesso a um Arquivo ou Documento, e o tipo de cada um. */
export function DepartamentosAdicionaisField({ departamentoId, departamentos, values, onChange, explicacao }: Props) {
  const id = useId();
  // Os desativados não são oferecidos, mas os já liberados continuam.
  const desativado = (adicional: string) => departamentos?.every((departamento) => departamento.id !== adicional) === true;
  const escolhidos = values.map(({ departamentoId: adicional }) => adicional).filter((adicional) => !desativado(adicional));

  function escolher(ids: readonly string[]) {
    const novos = (departamentos ?? []).filter((d) => ids.includes(d.id) && !escolhidos.includes(d.id));
    onChange([
      ...values.filter(({ departamentoId: adicional }) => ids.includes(adicional) || desativado(adicional)),
      ...novos.map((d) => ({ departamentoId: d.id, nome: d.nome, tipo: TIPO_DE_ACESSO.LEITURA })),
    ]);
  }

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-muted-foreground">
        {LABEL}
      </label>
      <MultiCombobox
        id={id}
        values={escolhidos}
        onValuesChange={escolher}
        options={(departamentos ?? [])
          .filter((d) => d.id !== departamentoId)
          .map((d) => ({ value: d.id, label: d.nome }))}
        disabled={!departamentos}
        placeholder="Nenhum departamento adicional"
        searchPlaceholder="Buscar departamento…"
      />
      <p className="mt-1 text-xs text-muted-foreground">{explicacao}</p>
      {values.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-background">
          {values.map((adicional) => (
            <li
              key={adicional.departamentoId}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2"
            >
              <span className="min-w-0 text-sm text-foreground">
                <span className="wrap-anywhere">{adicional.nome}</span>
                {desativado(adicional.departamentoId) && (
                  <span className="ml-2 text-xs text-muted-foreground">Desativado</span>
                )}
              </span>
              <TipoDeAcessoEscolha
                departamento={adicional.nome}
                value={adicional.tipo}
                onChange={(tipo) => onChange(values.map((outro) => (outro === adicional ? { ...adicional, tipo } : outro)))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Os mesmos, para quem não pode mudá-los. */
export function DepartamentosAdicionaisSomenteLeitura({ values }: Pick<Props, 'values'>) {
  return (
    <ReadOnlyField
      label={LABEL}
      value={adicionaisPorExtenso(values) || 'Nenhum departamento adicional'}
      hint="Só quem gerencia os arquivos do departamento dono pode mudá-los."
    />
  );
}
