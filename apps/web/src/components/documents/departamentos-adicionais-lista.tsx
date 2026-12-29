import { TIPO_DE_ACESSO_ROTULO, type DepartamentoAdicionalDto, type TipoDeAcesso } from '@ged/types';

const CLS: Readonly<Record<TipoDeAcesso, string>> = {
  LEITURA: 'bg-foreground/5 text-muted-foreground',
  EDICAO: 'ring-1 ring-inset ring-primary/40 text-primary',
};

/** Os departamentos adicionais de um item, com o tipo de cada um. */
export function DepartamentosAdicionaisLista({ adicionais }: { readonly adicionais: readonly DepartamentoAdicionalDto[] }) {
  return (
    <ul className="space-y-1">
      {adicionais.map(({ departamentoId, nome, tipo }) => (
        <li key={departamentoId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 wrap-anywhere">{nome}</span>
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${CLS[tipo]}`}>
            {TIPO_DE_ACESSO_ROTULO[tipo]}
          </span>
        </li>
      ))}
    </ul>
  );
}
