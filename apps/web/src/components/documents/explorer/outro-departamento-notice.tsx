import { Building2 } from 'lucide-react';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { EmptyState } from '@/components/ui/empty-state';

interface Props {
  /** "Este arquivo" ou "Este dossiê". */
  readonly item: string;
  readonly departamentoId: string;
}

/** No lugar da lista de um item, aberto por link, que não é do Departamento ativo. */
export function OutroDepartamentoNotice({ item, departamentoId }: Props) {
  const { departments } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();
  const nome = nomeDepartamento(departamentoId);
  const podeTrocar = departments.some(({ id }) => id === departamentoId);

  return (
    <EmptyState
      icon={<Building2 className="h-8 w-8" strokeWidth={1.5} />}
      title={`${item} é de outro departamento${nome === null ? '' : `: ${nome}`}.`}
      suggestions={podeTrocar ? ['Para ver o conteúdo, troque o departamento no topo da tela.'] : undefined}
    />
  );
}
