'use client';

import { useClasses } from '@/hooks/use-classes';
import { rotuloClasse } from '@/lib/classes';
import { Combobox } from '@/components/ui/combobox';

interface Props {
  readonly value: string;
  readonly onChange: (classeId: string) => void;
}

/** Filtro por Classe folha (só folhas recebem Dossiês e Documentos). */
export function ClasseFilter({ value, onChange }: Props) {
  const { data: classes } = useClasses();
  const options = [
    { value: '', label: 'Todas as Classes' },
    ...(classes ?? [])
      .filter((c) => c.folha)
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }))
      .map((c) => ({ value: c.id, label: rotuloClasse(c) })),
  ];

  return (
    <Combobox value={value} onValueChange={onChange} options={options} placeholder="Todas as Classes" />
  );
}
