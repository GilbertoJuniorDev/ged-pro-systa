import type { DocumentDto } from '@/types';

interface Props {
  readonly document: Pick<DocumentDto, 'exclusaoPendente'>;
}

// Selo do documento com pedido de exclusão aguardando aprovação (GED).
export function ExclusaoPendenteBadge({ document }: Props) {
  const pedido = document.exclusaoPendente;
  if (!pedido) return null;
  const solicitadaEm = new Date(pedido.solicitadaEm).toLocaleDateString('pt-BR');
  return (
    <span
      title={`Pedida em ${solicitadaEm}: ${pedido.motivo}`}
      className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-danger/40 text-danger"
    >
      Exclusão pendente
    </span>
  );
}
