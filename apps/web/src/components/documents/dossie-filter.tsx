'use client';

import { useActiveDepartment } from '@/hooks/use-active-department';
import { useOpcoesDeDossie } from '@/hooks/use-opcoes-do-acervo';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (dossieId: string) => void;
}

/** Filtro por Dossiê do Departamento ativo. */
export function DossieFilter({ value, onChange }: Props) {
  const { departmentId } = useActiveDepartment();
  const opcoes = useOpcoesDeDossie({ query: { departamentoId: departmentId }, value });

  return (
    <FilterSelect label="Dossiê" allLabel="Todos os dossiês" value={value} onChange={onChange} {...opcoes} />
  );
}
