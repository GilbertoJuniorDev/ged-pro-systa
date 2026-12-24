'use client';

import { useClasses } from '@/hooks/use-classes';
import { useModoUso } from '@/hooks/use-modo-uso';
import { rotuloClasse } from '@/lib/classes';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (classeId: string) => void;
}

/** Filtro por Classe folha (só folhas recebem Dossiês e Documentos); no RED, "Categoria". */
export function ClasseFilter({ value, onChange }: Props) {
  const { isGed } = useModoUso();
  const { data: classes } = useClasses();
  const options = (classes ?? [])
    .filter((c) => c.folha)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }))
    .map((c) => ({ value: c.id, label: rotuloClasse(c) }));
  // Filtro vindo do endereço com uma Classe que não existe mais: continua visível.
  if (value !== '' && classes && !options.some((option) => option.value === value)) {
    options.unshift({ value, label: isGed ? 'Classe não encontrada' : 'Categoria não encontrada' });
  }

  return (
    <FilterSelect
      label={isGed ? 'Classe' : 'Categoria'}
      allLabel={isGed ? 'Todas as Classes' : 'Todas as categorias'}
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}
