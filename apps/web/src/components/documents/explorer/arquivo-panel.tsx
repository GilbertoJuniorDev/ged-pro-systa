'use client';

import { useState } from 'react';
import { FileQuestion, Plus } from 'lucide-react';
import { ARQUIVO_STATUS, type ArquivoDto } from '@/types';
import { ApiError } from '@/lib/api-client';
import { arquivoEhDoDepartamento } from '@/lib/arquivos';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useArquivo } from '@/hooks/use-arquivos';
import { useDossies, useDossiesIndicadores } from '@/hooks/use-dossies';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { ArquivoDados } from '../arquivos/arquivo-dados';
import { CreateDossieDialog } from '../create-dossie-dialog';
import { DossiesTable } from './dossies-table';
import { OutroDepartamentoNotice } from './outro-departamento-notice';

const PAGE_LIMIT = 20;
// Um id malformado no endereço dá 400, e um Arquivo fora do acesso do usuário, 404.
const NAO_EXISTE: readonly number[] = [400, 404];

/** Um Arquivo aberto no Acervo: os dados dele e os Dossiês que guarda. */
export function ArquivoPanel({ arquivoId }: { readonly arquivoId: string }) {
  const { departmentId = '' } = useActiveDepartment();
  const { data: arquivo, error } = useArquivo(arquivoId);

  if (arquivo) {
    return (
      <>
        <ArquivoDados arquivo={arquivo} />
        {arquivoEhDoDepartamento(arquivo, departmentId) ? (
          <DossiesDoArquivo arquivo={arquivo} />
        ) : (
          <OutroDepartamentoNotice item="Este arquivo" departamentoId={arquivo.departamentoId} />
        )}
      </>
    );
  }
  if (!error) return <Skeleton className="h-40 w-full" />;
  const naoExiste = error instanceof ApiError && NAO_EXISTE.includes(error.statusCode);
  return (
    <EmptyState
      icon={<FileQuestion className="size-8" strokeWidth={1.5} aria-hidden="true" />}
      title={naoExiste ? 'Arquivo não encontrado.' : 'Erro ao carregar o arquivo.'}
      suggestions={naoExiste ? ['Ele pode ter sido removido, ou você não tem acesso a ele.'] : undefined}
    />
  );
}

/** Por que a API recusaria um Dossiê novo neste Arquivo. */
function motivoParaNaoVincular(arquivo: ArquivoDto, departamentoAtivo: string | undefined): string | undefined {
  // Antes da situação: num Arquivo de outro departamento, reabrir não bastaria.
  if (arquivo.departamentoId !== departamentoAtivo) {
    return `Só ${arquivo.departamentoNome}, dono deste arquivo, vincula dossiês a ele.`;
  }
  if (arquivo.status === ARQUIVO_STATUS.ENCERRADO) return 'Reabra o arquivo para vincular dossiês.';
  return undefined;
}

function DossiesDoArquivo({ arquivo }: { readonly arquivo: ArquivoDto }) {
  const { params, setParams } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const { hasPermission } = usePermissions();
  const [showCreate, setShowCreate] = useState(false);
  // Os filtros do endereço são da lista de onde se veio, e a trilha volta a ela com eles.
  const { data, isError } = useDossies({
    arquivoId: arquivo.id,
    departamentoId: departmentId,
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });
  const indicadores = useDossiesIndicadores({ departamentoId: departmentId });
  const impedimento = motivoParaNaoVincular(arquivo, departmentId);

  return (
    <section aria-labelledby="dossies-do-arquivo">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 id="dossies-do-arquivo" className="text-lg font-semibold text-foreground">
          Dossiês deste arquivo
        </h3>
        {hasPermission('DOSSIES_MANAGE') && impedimento && (
          <p className="text-sm text-muted-foreground">{impedimento}</p>
        )}
        {hasPermission('DOSSIES_MANAGE') && !impedimento && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-primary/40 px-4 text-sm font-medium text-primary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" aria-hidden="true" />
            Vincular dossiê
          </button>
        )}
      </div>

      <DossiesTable
        label="Dossiês do arquivo"
        dossies={data?.data}
        error={isError && 'Erro ao carregar dossiês.'}
        usaClasse={indicadores.data?.usaClasse}
        emptyTitle={
          params.q
            ? 'Nenhum dossiê encontrado com os filtros atuais.'
            : 'Nenhum dossiê vinculado a este arquivo.'
        }
        emptySuggestions={params.q || impedimento ? undefined : ['Vincule um dossiê já existente ou crie um novo.']}
      />
      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={['dossiê', 'dossiês']}
        />
      )}
      {showCreate && <CreateDossieDialog arquivoId={arquivo.id} onClose={() => setShowCreate(false)} />}
    </section>
  );
}
