'use client';

import { useDocuments } from '@/hooks/use-documents';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { Pagination } from '@/components/ui/pagination';
import { DocumentsTable } from './documents-table';

const PAGE_LIMIT = 20;

export function DossieDocumentsPanel({ dossieId }: { dossieId: string }) {
  const { params, setParams } = useExplorerParams();
  const { data, isError } = useDocuments({
    dossieId,
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });

  return (
    <>
      <DocumentsTable
        label="Documentos do dossiê"
        documents={data?.data}
        error={isError && 'Erro ao carregar documentos.'}
        // Todos usam a Classe do Dossiê: basta olhar esta página.
        usaClasse={data?.data.some((doc) => doc.classe !== null)}
        emptyTitle={
          params.q ? 'Nenhum documento encontrado com os filtros atuais.' : 'Nenhum documento neste dossiê.'
        }
        emptySuggestions={params.q ? undefined : ['Protocole um documento e vincule-o a este dossiê.']}
      />
      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={['documento', 'documentos']}
        />
      )}
    </>
  );
}
