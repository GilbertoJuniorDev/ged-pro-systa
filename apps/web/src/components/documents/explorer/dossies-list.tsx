'use client';

import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDossies, useDossiesIndicadores } from '@/hooks/use-dossies';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useModoUso } from '@/hooks/use-modo-uso';
import { FilterBar } from '@/components/ui/filter-bar';
import { Pagination } from '@/components/ui/pagination';
import { ArquivoFilter } from '../arquivo-filter';
import { ClasseFilter } from '../classe-filter';
import { StatusFilter } from '../status-filter';
import { StatusIndicadores } from '../status-indicadores';
import { DossiesTable } from './dossies-table';

const PAGE_LIMIT = 20;

const TEXTOS = {
  dossies: {
    label: 'Dossiês',
    vazio: 'Nenhum dossiê cadastrado.',
    sugestao: 'Crie o primeiro dossiê para agrupar documentos relacionados.',
    contagem: ['dossiê', 'dossiês'],
  },
  avulsos: {
    label: 'Dossiês avulsos',
    vazio: 'Nenhum dossiê avulso.',
    sugestao: 'Todo dossiê cadastrado está vinculado a um arquivo.',
    contagem: ['dossiê avulso', 'dossiês avulsos'],
  },
} as const;

/** Aba Dossiês, e os Dossiês da aba Avulsos (fora de qualquer Arquivo). */
export function DossiesList({ avulsos = false }: { readonly avulsos?: boolean }) {
  const { params, setParams } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const { isGed } = useModoUso();
  const arquivoId = avulsos ? '' : params.filtroArquivo;

  const filtros = {
    departamentoId: departmentId,
    ...(avulsos ? { semArquivo: true } : {}),
    arquivoId: arquivoId || undefined,
    classeId: params.classe || undefined,
    status: params.status || undefined,
    search: params.q || undefined,
  };
  const { data, isError } = useDossies({ ...filtros, page: params.page, limit: PAGE_LIMIT });
  const indicadores = useDossiesIndicadores(filtros);

  const usaClasse = isGed || (indicadores.data?.usaClasse ?? false);
  const temFiltro = [arquivoId, params.classe, params.status].some((filtro) => filtro !== '');
  const restringe = temFiltro || params.q !== '';
  const filtrar = (patch: Parameters<typeof setParams>[0]) => setParams({ ...patch, page: undefined });
  const textos = avulsos ? TEXTOS.avulsos : TEXTOS.dossies;

  return (
    <>
      <StatusIndicadores
        itens="dossiês"
        totais={indicadores.isPlaceholderData ? undefined : indicadores.data}
        isError={indicadores.isError}
        isFiltered={restringe}
      />

      <FilterBar
        isActive={temFiltro}
        onClear={() => filtrar({ filtroArquivo: undefined, classe: undefined, status: undefined })}
      >
        {!avulsos && (
          <ArquivoFilter value={params.filtroArquivo} onChange={(v) => filtrar({ filtroArquivo: v })} />
        )}
        {(usaClasse || params.classe !== '') && (
          <ClasseFilter value={params.classe} onChange={(v) => filtrar({ classe: v })} />
        )}
        <StatusFilter value={params.status} onChange={(v) => filtrar({ status: v })} />
      </FilterBar>

      <DossiesTable
        label={textos.label}
        dossies={data?.data}
        error={isError && 'Erro ao carregar dossiês.'}
        showArquivoColumn={!avulsos}
        usaClasse={usaClasse}
        emptyTitle={restringe ? 'Nenhum dossiê encontrado com os filtros atuais.' : textos.vazio}
        emptySuggestions={restringe ? ['Verifique a ortografia', 'Remova algum filtro'] : [textos.sugestao]}
      />

      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={textos.contagem}
        />
      )}
    </>
  );
}
