'use client';

import Link from 'next/link';
import type { DocumentDto } from '@/types';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { TableSkeletonRows } from '@/components/ui/table-skeleton-rows';
import {
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableRow,
  DataTableTd,
  DataTableTh,
} from '@/components/ui/data-table';

const COLUMNS = 5;

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

interface Props {
  readonly itens: readonly DocumentDto[];
  readonly isLoading: boolean;
  readonly usuarioId: string | undefined;
  readonly nomeDepartamento: (id: string | null) => string;
  readonly onAprovar: (documento: DocumentDto) => void;
  readonly onRecusar: (documento: DocumentDto) => void;
}

// Tabela dos pedidos de exclusão; o próprio pedido do usuário não tem ações.
export function ExclusoesPendentesTable({
  itens,
  isLoading,
  usuarioId,
  nomeDepartamento,
  onAprovar,
  onRecusar,
}: Props) {
  return (
    <DataTable>
      <DataTableHead>
        <DataTableTh>Documento</DataTableTh>
        <DataTableTh>Departamento</DataTableTh>
        <DataTableTh>Motivo</DataTableTh>
        <DataTableTh>Pedido em</DataTableTh>
        <DataTableTh align="right">Ações</DataTableTh>
      </DataTableHead>
      <DataTableBody>
        {isLoading ? (
          <TableSkeletonRows columns={COLUMNS} />
        ) : itens.length === 0 ? (
          <tr>
            <td colSpan={COLUMNS}>
              <EmptyState title="Nenhum pedido de exclusão pendente" />
            </td>
          </tr>
        ) : (
          itens.map((doc) => {
            const pedido = doc.exclusaoPendente;
            if (!pedido) return null;
            const proprioPedido = pedido.solicitadaPor === usuarioId;
            return (
              <DataTableRow key={doc.id}>
                <DataTableTd>
                  <Link
                    href={`/documents/${doc.id}`}
                    className="font-medium text-foreground transition-colors hover:text-primary-hover"
                  >
                    {doc.nome}
                  </Link>
                  <p className="text-xs text-muted-foreground">{doc.numeroProtocolo}</p>
                </DataTableTd>
                <DataTableTd className="text-muted-foreground">
                  {doc.departamentoId === null ? (
                    <SemDepartamentoBadge />
                  ) : (
                    nomeDepartamento(doc.departamentoId)
                  )}
                </DataTableTd>
                <DataTableTd className="max-w-xs text-muted-foreground">
                  {pedido.motivo}
                </DataTableTd>
                <DataTableTd className="text-muted-foreground">
                  {formatarData(pedido.solicitadaEm)}
                </DataTableTd>
                <DataTableTd align="right">
                  {proprioPedido ? (
                    <span className="text-xs italic text-muted-foreground">
                      Seu pedido — outro usuário decide
                    </span>
                  ) : (
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => onAprovar(doc)}
                        className="cursor-pointer rounded-pill border border-danger/40 px-3 py-1 text-xs text-danger transition-colors hover:border-danger"
                      >
                        Aprovar
                      </button>
                      <button
                        onClick={() => onRecusar(doc)}
                        className="cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
                      >
                        Recusar
                      </button>
                    </div>
                  )}
                </DataTableTd>
              </DataTableRow>
            );
          })
        )}
      </DataTableBody>
    </DataTable>
  );
}
