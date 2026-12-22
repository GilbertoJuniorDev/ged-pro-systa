import { NIVEL_ACESSO } from '@ged/types';
import type { NivelAcesso } from '@/types';
import { CONFIDENCIAIS, type ExplorerParams } from '@/hooks/use-explorer-params';
import { FilterSelect } from '@/components/ui/filter-bar';
import { NIVEL_ACESSO_LABEL } from './nivel-acesso-badge';

const OPTIONS = [
  ...Object.entries(NIVEL_ACESSO_LABEL).map(([value, label]) => ({ value, label })),
  { value: CONFIDENCIAIS, label: 'Confidenciais (Restrito e Sigiloso)' },
];

/** Os níveis que a API recebe para o filtro escolhido. */
export function niveisDoFiltro(conf: ExplorerParams['conf']): readonly NivelAcesso[] | undefined {
  if (conf === '') return undefined;
  return conf === CONFIDENCIAIS ? [NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO] : [conf];
}

interface Props {
  readonly value: ExplorerParams['conf'];
  readonly onChange: (conf: string) => void;
}

export function NivelAcessoFilter({ value, onChange }: Props) {
  return (
    <FilterSelect
      label="Nível de acesso"
      allLabel="Todos os níveis"
      value={value}
      onChange={onChange}
      options={OPTIONS}
    />
  );
}
