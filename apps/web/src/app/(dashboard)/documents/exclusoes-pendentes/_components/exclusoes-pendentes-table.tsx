'use client';

import type { DocumentDto } from '@/types';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { ListTable } from '@/components/ui/list-table';

interface Props {
  /** `undefined` = carregando. */
  readonly itens: readonly DocumentDto[] | undefined;
  readonly error: string | false;
  /** Há busca ligada. */
  readonly isFiltered: boolean;
  readonly usuarioId: string | undefined;
  readonly onAprovar: (documento: DocumentDto) => void;
  readonly onRecusar: (documento: DocumentDto) => void;
}

/** Pedidos de exclusão. Ninguém decide o próprio pedido: nele não há ações. */
export function ExclusoesPendentesTable({
  itens,
  error,
  isFiltered,
  usuarioId,
  onAprovar,
  onRecusar,
}: Props) {
  const proprioPedido = (doc: DocumentDto) => doc.exclusaoPendente?.solicitadaPor === usuarioId;

  return (
    <ListTable
      label="Pedidos de exclusão"
      columns={[
        {
          header: 'Documento',
          cell: (doc) => doc.nome,
          note: (doc) => (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">{doc.numeroProtocolo}</span>
              {doc.departamentoId === null && <SemDepartamentoBadge />}
            </span>
          ),
        },
        {
          header: 'Motivo',
          cell: (doc) => doc.exclusaoPendente?.motivo,
          note: (doc) =>
            proprioPedido(doc) && (
              <span className="text-xs text-muted-foreground">Seu pedido: outro usuário decide</span>
            ),
          className: 'break-words md:max-w-xs',
        },
        {
          header: 'Pedido em',
          cell: (doc) =>
            doc.exclusaoPendente &&
            new Date(doc.exclusaoPendente.solicitadaEm).toLocaleDateString('pt-BR'),
          className: 'tabular-nums',
        },
      ]}
      rows={itens}
      rowKey={(doc) => doc.id}
      rowLabel={(doc) => doc.nome}
      error={error}
      empty={{
        title: isFiltered
          ? 'Nenhum pedido encontrado com essa busca.'
          : 'Nenhum pedido de exclusão pendente.',
      }}
      rowHref={(doc) => `/documents/${doc.id}`}
      actions={(doc) =>
        proprioPedido(doc)
          ? []
          : [
              { label: 'Recusar', onSelect: () => onRecusar(doc) },
              { label: 'Aprovar', tone: 'danger', onSelect: () => onAprovar(doc) },
            ]
      }
    />
  );
}
