'use client';

import { useActiveDepartment } from '@/hooks/use-active-department';
import { useOpcoesDeArquivo } from '@/hooks/use-opcoes-do-acervo';
import { FilterSelect } from '@/components/ui/filter-bar';

interface Props {
  readonly value: string;
  readonly onChange: (arquivoId: string) => void;
}

/** Filtro por Arquivo do Departamento ativo. */
export function ArquivoFilter({ value, onChange }: Props) {
  const { departmentId } = useActiveDepartment();
  const opcoes = useOpcoesDeArquivo({
    query: { departamentoId: departmentId },
    value,
    semNome: 'Arquivo não encontrado',
  });

  return (
    <FilterSelect label="Arquivo" allLabel="Todos os arquivos" value={value} onChange={onChange} {...opcoes} />
  );
}
