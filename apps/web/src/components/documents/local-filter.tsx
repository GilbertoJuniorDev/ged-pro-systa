'use client';

import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { opcoesDeLocal } from '@/lib/enderecamento';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (enderecamentoId: string) => void;
}

/** Filtro por local do Endereçamento; a API inclui os sublocais. */
export function LocalFilter({ value, onChange }: Props) {
  const { data: locais } = useEnderecamentos();
  const options = opcoesDeLocal(locais ?? []);
  // Filtro vindo do endereço com um local que não existe mais: continua visível.
  if (value !== '' && locais && !options.some((option) => option.value === value)) {
    options.unshift({ value, label: 'Local não encontrado' });
  }

  return (
    <FilterSelect
      label="Localização"
      allLabel="Todos os locais"
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}
