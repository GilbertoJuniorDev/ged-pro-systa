'use client';

import { useDocuments } from '@/hooks/use-documents';
import { useDepartmentName } from '@/hooks/use-active-department';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { Pagination } from '@/components/ui/pagination';
import { DocumentsTable } from './documents-table';

const PAGE_LIMIT = 20;

export function DossieDocumentsPanel({ dossieId }: { dossieId: string }) {
  const { params, setParams } = useExplorerParams();
  const nomeById = useDepartmentName();

  const { data, isLoading, isError } = useDocuments({
    dossieId,
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });

  if (isError) {
    return <p className="py-4 text-sm text-danger">Erro ao carregar documentos.</p>;
  }

  const documentos = data?.data ?? [];
  const total = data?.total ?? 0;

  return (
    <>
      <DocumentsTable
        documents={documentos}
        isLoading={isLoading}
        departamentoNomeById={nomeById}
        showDossieColumn={false}
        emptyTitle={
          params.q
            ? 'Nenhum documento encontrado com os filtros atuais.'
            : 'Nenhum documento neste dossiê.'
        }
        emptySuggestions={params.q ? undefined : ['Envie um documento e vincule-o a este dossiê.']}
      />

      <Pagination
        total={total}
        page={params.page}
        limit={PAGE_LIMIT}
        onPageChange={(p) => setParams({ page: p })}
        itemLabel={['documento', 'documentos']}
      />
    </>
  );
}
