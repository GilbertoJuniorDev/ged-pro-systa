'use client';

import { useState } from 'react';
import type { DocumentDto } from '@/types';
import {
  useAprovarExclusao,
  useExclusoesPendentes,
  useRecusarExclusao,
} from '@/hooks/use-exclusao-pendente';
import { usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useAuth } from '@/hooks/use-auth';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { SearchInput } from '@/components/ui/search-input';
import { RecusarExclusaoDialog } from './recusar-exclusao-dialog';
import { ExclusoesPendentesTable } from './exclusoes-pendentes-table';

const PAGE_LIMIT = 20;

// Pedidos de exclusão (GED) aguardando decisão. Ninguém decide o próprio pedido.
export function ExclusoesPendentesPageClient() {
  const { hasPermission } = usePermissions();
  const { isGed } = useModoUso();
  const podeAprovar = isGed && hasPermission('DOCUMENTS_APPROVE_DELETE');
  const { departmentId } = useActiveDepartment();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [aprovarAlvo, setAprovarAlvo] = useState<DocumentDto | null>(null);
  const [recusarAlvo, setRecusarAlvo] = useState<DocumentDto | null>(null);
  const { data, isError } = useExclusoesPendentes({
    departamentoId: departmentId,
    incluirSemDepartamento: true,
    search: search || undefined,
    page,
    limit: PAGE_LIMIT,
    enabled: podeAprovar,
  });
  const { user } = useAuth();
  const usuarioId = user?.id ?? user?.sub;
  const aprovar = useAprovarExclusao();
  const recusar = useRecusarExclusao();

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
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
          <ExclusoesPendentesTable
            itens={data?.data}
            error={isError && 'Erro ao carregar os pedidos de exclusão.'}
            isFiltered={search !== ''}
            usuarioId={usuarioId}
            onAprovar={setAprovarAlvo}
            onRecusar={setRecusarAlvo}
          />
          {data && (
            <Pagination
              total={data.total}
              page={data.page}
              limit={data.limit}
              onPageChange={setPage}
              itemLabel={['pedido', 'pedidos']}
            />
          )}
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
            aprovar.mutate(aprovarAlvo.id, { onSuccess: () => setAprovarAlvo(null) })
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
              { onSuccess: () => setRecusarAlvo(null) },
            )
          }
          onClose={() => setRecusarAlvo(null)}
        />
      )}
    </main>
  );
}
