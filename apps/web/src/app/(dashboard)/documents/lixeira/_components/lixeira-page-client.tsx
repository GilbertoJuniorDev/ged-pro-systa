'use client';

import { useState } from 'react';
import type { DocumentoNaLixeiraDto } from '@/types';
import { useLixeira, useRestaurarDocumento } from '@/hooks/use-lixeira';
import { isFullAccessRole, usePermissions } from '@/hooks/use-permissions';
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

const PAGE_LIMIT = 20;
const COLUMNS = 6;

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

export function LixeiraPageClient() {
  const { hasPermission } = usePermissions();
  const podeExcluir = hasPermission('DOCUMENTS_DELETE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [restaurarAlvo, setRestaurarAlvo] = useState<DocumentoNaLixeiraDto | null>(null);
  const { data, isLoading, isError } = useLixeira({
    search: search || undefined,
    page,
    limit: PAGE_LIMIT,
    enabled: podeExcluir,
  });
  const { user } = useAuth();
  // Só papéis privilegiados listam todos os departamentos; os demais usam os da sessão.
  const { data: departamentos } = useDepartments(isFullAccessRole(user?.role));
  const restaurar = useRestaurarDocumento();

  function nomeDepartamento(id: string | null): string {
    if (!id) return '—';
    return (departamentos ?? user?.departamentos)?.find((d) => d.id === id)?.nome ?? '—';
  }

  const itens = data?.data ?? [];

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Lixeira</h2>
        <p className="text-muted-foreground">
          Documentos excluídos ficam aqui por 30 dias e podem ser restaurados. Depois disso, são
          apagados definitivamente junto com o arquivo enviado.
        </p>
      </div>

      {!podeExcluir ? (
        <EmptyState title="Você não tem permissão para ver a Lixeira." />
      ) : isError ? (
        <p className="py-4 text-sm text-danger">Erro ao carregar a Lixeira.</p>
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
              <DataTableTh>Excluído em</DataTableTh>
              <DataTableTh>Apagado em</DataTableTh>
              <DataTableTh align="right">Ações</DataTableTh>
            </DataTableHead>
            <DataTableBody>
              {isLoading ? (
                <TableSkeletonRows columns={COLUMNS} />
              ) : itens.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS}>
                    <EmptyState title="A Lixeira está vazia" />
                  </td>
                </tr>
              ) : (
                itens.map((doc) => (
                  <DataTableRow key={doc.id}>
                    <DataTableTd>
                      <p className="font-medium text-foreground">{doc.nome}</p>
                      <p className="text-xs text-muted-foreground">{doc.numeroProtocolo}</p>
                    </DataTableTd>
                    <DataTableTd className="text-muted-foreground">
                      {nomeDepartamento(doc.departamentoId)}
                    </DataTableTd>
                    <DataTableTd className="max-w-xs text-muted-foreground">
                      {doc.motivoExclusao}
                    </DataTableTd>
                    <DataTableTd className="text-muted-foreground">
                      {formatarData(doc.excluidoEm)}
                    </DataTableTd>
                    <DataTableTd className="text-muted-foreground">
                      {formatarData(doc.purgaEm)}
                    </DataTableTd>
                    <DataTableTd align="right">
                      <button
                        onClick={() => setRestaurarAlvo(doc)}
                        className="cursor-pointer rounded-lg border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
                      >
                        Restaurar
                      </button>
                    </DataTableTd>
                  </DataTableRow>
                ))
              )}
            </DataTableBody>
          </DataTable>
          <Pagination
            total={data?.total ?? 0}
            page={data?.page ?? page}
            limit={data?.limit ?? PAGE_LIMIT}
            onPageChange={setPage}
            itemLabel={['documento', 'documentos']}
          />
        </>
      )}

      {restaurarAlvo && (
        <ConfirmDialog
          title="Restaurar documento?"
          description={`O documento "${restaurarAlvo.nome}" volta para o Acervo como estava antes da exclusão.`}
          confirmLabel="Restaurar documento"
          pendingLabel="Restaurando…"
          isPending={restaurar.isPending}
          onConfirm={() =>
            restaurar.mutate(restaurarAlvo.id, { onSettled: () => setRestaurarAlvo(null) })
          }
          onCancel={() => setRestaurarAlvo(null)}
        />
      )}
    </main>
  );
}
