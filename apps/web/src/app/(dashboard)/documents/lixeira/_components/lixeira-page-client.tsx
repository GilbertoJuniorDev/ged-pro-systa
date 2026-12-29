'use client';

import { useState } from 'react';
import type { DocumentoNaLixeiraDto } from '@/types';
import { useLixeira, useRestaurarDocumento } from '@/hooks/use-lixeira';
import { usePermissions } from '@/hooks/use-permissions';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { SearchInput } from '@/components/ui/search-input';

const PAGE_LIMIT = 20;

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

const podeRestaurar = ({ acoes }: DocumentoNaLixeiraDto): boolean => acoes.includes('GERENCIAR_LIXEIRA');

export function LixeiraPageClient() {
  const { temNoDepartamento } = usePermissions();
  const podeGerenciar = temNoDepartamento('GERENCIAR_LIXEIRA');
  const { departmentId } = useActiveDepartment();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [restaurarAlvo, setRestaurarAlvo] = useState<DocumentoNaLixeiraDto | null>(null);
  const { data, isError } = useLixeira({
    departamentoId: departmentId,
    incluirSemDepartamento: true,
    search: search || undefined,
    page,
    limit: PAGE_LIMIT,
    enabled: podeGerenciar,
  });
  const nomeDepartamento = useDepartmentName();
  const restaurar = useRestaurarDocumento();

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Lixeira</h2>
        <p className="text-muted-foreground">
          Documentos excluídos ficam aqui por 30 dias e podem ser restaurados. Depois disso, são
          apagados definitivamente junto com o arquivo enviado.
        </p>
      </div>

      {!podeGerenciar ? (
        <EmptyState title="Você não tem permissão para ver a Lixeira." />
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
          <ListTable
            label="Documentos na Lixeira"
            columns={[
              {
                header: 'Documento',
                cell: (doc) => doc.nome,
                note: (doc) => (
                  <span className="flex flex-col text-xs font-normal text-muted-foreground">
                    <span>{doc.numeroProtocolo}</span>
                    {!podeRestaurar(doc) && <span>Você não pode restaurar este documento.</span>}
                  </span>
                ),
              },
              {
                header: 'Departamento',
                cell: (doc) =>
                  doc.departamentoId === null ? (
                    <SemDepartamentoBadge />
                  ) : (
                    (nomeDepartamento(doc.departamentoId) ?? '—')
                  ),
              },
              { header: 'Motivo', cell: (doc) => doc.motivoExclusao, className: 'md:max-w-xs' },
              { header: 'Excluído em', cell: (doc) => formatarData(doc.excluidoEm) },
              { header: 'Apagado em', cell: (doc) => formatarData(doc.purgaEm) },
            ]}
            rows={data?.data}
            rowKey={(doc) => doc.id}
            rowLabel={(doc) => doc.nome}
            error={isError && 'Erro ao carregar a Lixeira.'}
            empty={
              search
                ? { title: 'Nenhum documento encontrado na Lixeira.' }
                : { title: 'A Lixeira está vazia' }
            }
            actions={(doc) => [
              podeRestaurar(doc) && { label: 'Restaurar', onSelect: () => setRestaurarAlvo(doc) },
            ]}
          />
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
            restaurar.mutate(restaurarAlvo.id, { onSuccess: () => setRestaurarAlvo(null) })
          }
          onCancel={() => setRestaurarAlvo(null)}
        />
      )}
    </main>
  );
}
