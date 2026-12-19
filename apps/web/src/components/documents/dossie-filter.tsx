'use client';

import { useState } from 'react';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useDossie, useDossieOptions } from '@/hooks/use-dossies';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (dossieId: string) => void;
}

/** Filtro por Dossiê do Departamento ativo. Busca no servidor: a lista pode passar de 100. */
export function DossieFilter({ value, onChange }: Props) {
  const { departmentId } = useActiveDepartment();
  const [busca, setBusca] = useState('');
  const { data: dossies } = useDossieOptions(departmentId, useDebouncedValue(busca, 300));
  const options = (dossies ?? []).map((d) => ({ value: d.id, label: d.nome }));

  // O escolhido pode vir do endereço, sem estar entre as opções carregadas.
  const foraDaLista = value !== '' && !options.some((option) => option.value === value);
  const { data: escolhido, isError } = useDossie(foraDaLista ? value : undefined);
  if (foraDaLista) {
    options.unshift({
      value,
      label: escolhido?.nome ?? (isError ? 'Dossiê não encontrado' : 'Carregando…'),
    });
  }

  return (
    <FilterSelect
      label="Dossiê"
      allLabel="Todos os dossiês"
      value={value}
      onChange={onChange}
      options={options}
      onSearch={setBusca}
    />
  );
}
