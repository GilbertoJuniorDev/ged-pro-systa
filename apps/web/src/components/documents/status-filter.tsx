import { FilterSelect } from '@/components/ui/filter-bar';

const OPTIONS = [
  { value: 'ABERTO', label: 'Aberto' },
  { value: 'ENCERRADO', label: 'Encerrado' },
];

interface Props {
  readonly value: string;
  readonly onChange: (status: string) => void;
}

/** Status de Arquivos e de Dossiês. */
export function StatusFilter({ value, onChange }: Props) {
  return (
    <FilterSelect label="Status" allLabel="Todos os status" value={value} onChange={onChange} options={OPTIONS} />
  );
}
