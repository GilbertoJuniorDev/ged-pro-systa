import { useActiveDepartment } from '@/hooks/use-active-department';
import { ReadOnlyField } from '@/components/ui/read-only-field';

interface Props {
  readonly label?: string;
  /** Na edição: o departamento do próprio item, que não muda. Ausente num novo cadastro. */
  readonly nome?: string;
  /** Por que não muda, se não for por estar editando. */
  readonly hint?: string;
}

/** Departamento de um cadastro, só para leitura: num novo, o Departamento ativo, que só troca pela Tarja. */
export function DepartamentoField({ label = 'Departamento', nome, hint }: Props) {
  const { department } = useActiveDepartment();

  return (
    <ReadOnlyField
      label={label}
      value={nome ?? department?.nome ?? '—'}
      hint={hint ?? (nome === undefined ? 'É o Departamento ativo, no topo da tela.' : 'Não muda ao editar.')}
    />
  );
}
