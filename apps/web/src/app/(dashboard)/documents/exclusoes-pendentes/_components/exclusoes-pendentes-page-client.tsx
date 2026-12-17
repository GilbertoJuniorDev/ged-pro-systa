'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { DocumentDto } from '@/types';
import {
  useAprovarExclusao,
  useExclusoesPendentes,
  useRecusarExclusao,
} from '@/hooks/use-exclusao-pendente';
import { isFullAccessRole, usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useAuth } from '@/hooks/use-auth';
import { useDepartments } from '@/hooks/use-departments';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { SearchInput } from '@/components/ui/search-input';
import { TableSkeletonRows } from '@/components/ui/table-skeleton-rows';
import {
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableRow,
  DataTableTd,
  DataTableTh,
} from '@/components/ui/data-table';
import { RecusarExclusaoDialog } from './recusar-exclusao-dialog';

const PAGE_LIMIT = 20;
const COLUMNS = 5;

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

// Pedidos de exclusão (GED) aguardando decisão. Ninguém decide o próprio pedido.
export function ExclusoesPendentesPageClient() {
  const { hasPermission } = usePermissions();
  const { isGed } = useModoUso();
  const podeAprovar = isGed && hasPermission('DOCUMENTS_APPROVE_DELETE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [aprovarAlvo, setAprovarAlvo] = useState<DocumentDto | null>(null);
  const [recusarAlvo, setRecusarAlvo] = useState<DocumentDto | null>(null);
  const { data, isLoading, isError } = useExclusoesPendentes({
    search: search || undefined,
    page,
    limit: PAGE_LIMIT,
    enabled: podeAprovar,
  });
  const { user } = useAuth();
  const usuarioId = user?.id ?? user?.sub;
  // Só papéis privilegiados listam todos os departamentos; os demais usam os da sessão.
  const { data: departamentos } = useDepartments(isFullAccessRole(user?.role));
  const aprovar = useAprovarExclusao();
  const recusar = useRecusarExclusao();

  function nomeDepartamento(id: string | null): string {
    if (!id) return '—';
    return (departamentos ?? user?.departamentos)?.find((d) => d.id === id)?.nome ?? '—';
  }

  const itens = data?.data ?? [];

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Exclusões pendentes</h2>
        <p className="text-muted-foreground">
          Pedidos de exclusão de documentos protocolados por erro. Aprovado, o documento vai para
          a Lixeira; recusado, continua no Acervo.
        </p>
      </div>

      {!isGed ? (
        <EmptyState title="Exclusões pendentes existem apenas no modo GED." />
      ) : !podeAprovar ? (
        <EmptyState title="Você não tem permissão para aprovar exclusões." />
      ) : isError ? (
        <p className="py-4 text-sm text-danger">Erro ao carregar os pedidos de exclusão.</p>
      ) : (
        <>
          <div className="mb-4 max-w-sm">
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Buscar por nome ou arquivo…"
            />
          </div>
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
                        {nomeDepartamento(doc.departamentoId)}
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
                              onClick={() => setAprovarAlvo(doc)}
                              className="cursor-pointer rounded-lg border border-danger/40 px-3 py-1 text-xs text-danger transition-colors hover:border-danger"
                            >
                              Aprovar
                            </button>
                            <button
                              onClick={() => setRecusarAlvo(doc)}
                              className="cursor-pointer rounded-lg border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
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
          <Pagination
            total={data?.total ?? 0}
            page={data?.page ?? page}
            limit={data?.limit ?? PAGE_LIMIT}
            onPageChange={setPage}
            itemLabel={['pedido', 'pedidos']}
          />
        </>
      )}

      {aprovarAlvo && (
        <ConfirmDialog
          title="Aprovar exclusão?"
          description={`O documento "${aprovarAlvo.nome}" vai para a Lixeira, onde pode ser restaurado em até 30 dias.`}
          confirmLabel="Aprovar exclusão"
          pendingLabel="Aprovando…"
          tone="danger"
          isPending={aprovar.isPending}
          onConfirm={() =>
            aprovar.mutate(aprovarAlvo.id, { onSettled: () => setAprovarAlvo(null) })
          }
          onCancel={() => setAprovarAlvo(null)}
        />
      )}

      {recusarAlvo && (
        <RecusarExclusaoDialog
          documento={recusarAlvo}
          isPending={recusar.isPending}
          onConfirm={(motivo) =>
            recusar.mutate(
              { id: recusarAlvo.id, motivo },
              { onSettled: () => setRecusarAlvo(null) },
            )
          }
          onClose={() => setRecusarAlvo(null)}
        />
      )}
    </main>
  );
}
