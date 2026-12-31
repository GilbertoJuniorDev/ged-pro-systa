'use client';

import { useDocumentosDoDossie } from '@/hooks/use-documents';
import { useDossiesDoArquivo } from '@/hooks/use-dossies';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { Pagination } from '@/components/ui/pagination';
import { DocumentsTable } from './documents-table';
import { DossiesTable } from './dossies-table';

/*
 * O que um Dossiê ou Arquivo de outro departamento, ou de um inativo, guarda, para quem abre o item por link.
 * Vem do próprio item, e não das listas do Departamento ativo; o que se pode em cada linha está nas `acoes` dela.
 */

const PAGE_LIMIT = 20;

export function DocumentosGuardados({ dossieId }: { readonly dossieId: string }) {
  const { params, setParams } = useExplorerParams();
  const { data, isError } = useDocumentosDoDossie(dossieId, {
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
        usaClasse={data?.data.some((doc) => doc.classe !== null)}
        emptyTitle={
          params.q ? 'Nenhum documento encontrado com os filtros atuais.' : 'Nenhum documento neste dossiê.'
        }
      />
      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(page) => setParams({ page })}
          itemLabel={['documento', 'documentos']}
        />
      )}
    </>
  );
}

export function DossiesGuardados({ arquivoId }: { readonly arquivoId: string }) {
  const { params, setParams } = useExplorerParams();
  const { data, isError } = useDossiesDoArquivo(arquivoId, {
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });

  return (
    <section aria-labelledby="dossies-do-arquivo">
      <h3 id="dossies-do-arquivo" className="mb-4 text-lg font-semibold text-foreground">
        Dossiês deste arquivo
      </h3>
      <DossiesTable
        label="Dossiês do arquivo"
        dossies={data?.data}
        error={isError && 'Erro ao carregar dossiês.'}
        usaClasse={data?.data.some((dossie) => dossie.classeId !== null)}
        emptyTitle={params.q ? 'Nenhum dossiê encontrado com os filtros atuais.' : 'Nenhum dossiê neste arquivo.'}
      />
      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(page) => setParams({ page })}
          itemLabel={['dossiê', 'dossiês']}
        />
      )}
    </section>
  );
}
