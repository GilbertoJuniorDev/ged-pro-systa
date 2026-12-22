'use client';

import { useState } from 'react';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useArquivo, useArquivos } from '@/hooks/use-arquivos';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { tituloDoArquivo } from '@/lib/arquivos';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (arquivoId: string) => void;
}

/** Filtro por Arquivo do Departamento ativo. Busca no servidor: a lista pode passar de 100. */
export function ArquivoFilter({ value, onChange }: Props) {
  const { departmentId } = useActiveDepartment();
  const [busca, setBusca] = useState('');
  const { data: arquivos } = useArquivos({
    departamentoId: departmentId,
    search: useDebouncedValue(busca, 300) || undefined,
    limit: 100,
  });
  const options = (arquivos?.data ?? []).map((a) => ({ value: a.id, label: tituloDoArquivo(a) }));

  // O escolhido pode vir do endereço, sem estar entre as opções carregadas.
  const foraDaLista = value !== '' && !options.some((option) => option.value === value);
  const { data: escolhido, isError } = useArquivo(foraDaLista ? value : undefined);
  if (foraDaLista) {
    options.unshift({
      value,
      label: escolhido ? tituloDoArquivo(escolhido) : isError ? 'Arquivo não encontrado' : 'Carregando…',
    });
  }

  return (
    <FilterSelect
      label="Arquivo"
      allLabel="Todos os arquivos"
      value={value}
      onChange={onChange}
      options={options}
      onSearch={setBusca}
    />
  );
}
