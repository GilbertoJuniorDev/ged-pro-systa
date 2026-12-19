'use client';

import { NIVEL_ACESSO } from '@ged/types';
import type { NivelAcesso } from '@/types';
import { useDocuments, useDocumentosIndicadores } from '@/hooks/use-documents';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { CONFIDENCIAIS, useExplorerParams, type ExplorerParams } from '@/hooks/use-explorer-params';
import { useModoUso } from '@/hooks/use-modo-uso';
import { FASE_LABEL } from '@/lib/fases';
import { FilterBar, FilterSelect } from '@/components/ui/filter-bar';
import { Pagination } from '@/components/ui/pagination';
import { ClasseFilter } from '../classe-filter';
import { DossieFilter } from '../dossie-filter';
import { NIVEL_ACESSO_LABEL } from '../nivel-acesso-badge';
import { DocumentsIndicadores } from './documents-indicadores';
import { DocumentsTable } from './documents-table';

const PAGE_LIMIT = 20;

const FASE_OPTIONS = Object.entries(FASE_LABEL).map(([value, label]) => ({ value, label }));
const NIVEL_OPTIONS = [
  ...Object.entries(NIVEL_ACESSO_LABEL).map(([value, label]) => ({ value, label })),
  { value: CONFIDENCIAIS, label: 'Confidenciais (Restrito e Sigiloso)' },
];

function niveis(conf: ExplorerParams['conf']): readonly NivelAcesso[] | undefined {
  if (conf === '') return undefined;
  return conf === CONFIDENCIAIS ? [NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO] : [conf];
}

function tituloVazio(avulsos: boolean, restringe: boolean): string {
  if (restringe) return 'Nenhum documento encontrado com os filtros atuais.';
  return avulsos ? 'Nenhum documento avulso.' : 'Nenhum documento encontrado.';
}

function sugestoes(avulsos: boolean, restringe: boolean): readonly string[] {
  if (restringe) return ['Verifique a ortografia', 'Remova algum filtro'];
  return avulsos
    ? ['Todo documento protocolado está vinculado a um dossiê.']
    : ['Protocole o primeiro documento para começar.'];
}

/** Aba Documentos, e os Documentos da aba Avulsos: totais, filtros, tabela e páginas. */
export function DocumentsList({ avulsos = false }: { readonly avulsos?: boolean }) {
  const { params, setParams } = useExplorerParams();
  // No RED não há Fase: o filtro some e um `fase` residual na URL é ignorado.
  const { isGed } = useModoUso();
  const { departmentId } = useActiveDepartment();
  const fase = isGed ? params.fase : '';
  const dossieId = avulsos ? '' : params.filtroDossie;

  const filtros = {
    departamentoId: departmentId,
    // Avulsos traz também os Documentos sem departamento, para quem já pode vê-los.
    ...(avulsos ? { semDossie: true, incluirSemDepartamento: true } : {}),
    dossieId: dossieId || undefined,
    classeId: params.classe || undefined,
    fase: fase || undefined,
    nivelAcesso: niveis(params.conf),
    validade: params.validade || undefined,
    search: params.q || undefined,
  };
  const { data, isError } = useDocuments({ ...filtros, page: params.page, limit: PAGE_LIMIT });
  const indicadores = useDocumentosIndicadores(filtros);

  const usaClasse = isGed || (indicadores.data?.usaClasse ?? false);
  const temFiltro = Boolean(dossieId || params.classe || fase || params.conf || params.validade);
  const restringe = temFiltro || params.q !== '';
  const filtrar = (patch: Parameters<typeof setParams>[0]) => setParams({ ...patch, page: undefined });

  return (
    <>
      <DocumentsIndicadores
        totais={indicadores.isPlaceholderData ? undefined : indicadores.data}
        isError={indicadores.isError}
        isFiltered={restringe}
      />

      <FilterBar
        isActive={temFiltro}
        onClear={() =>
          filtrar({
            filtroDossie: undefined,
            classe: undefined,
            fase: undefined,
            conf: undefined,
            validade: undefined,
          })
        }
      >
        {!avulsos && (
          <DossieFilter value={params.filtroDossie} onChange={(v) => filtrar({ filtroDossie: v })} />
        )}
        {(usaClasse || params.classe !== '') && (
          <ClasseFilter value={params.classe} onChange={(v) => filtrar({ classe: v })} />
        )}
        <FilterSelect
          label="Nível de acesso"
          allLabel="Todos os níveis"
          value={params.conf}
          onChange={(v) => filtrar({ conf: v })}
          options={NIVEL_OPTIONS}
        />
        {isGed && (
          <FilterSelect
            label="Fase"
            allLabel="Todas as fases"
            value={params.fase}
            onChange={(v) => filtrar({ fase: v })}
            options={FASE_OPTIONS}
          />
        )}
      </FilterBar>

      <DocumentsTable
        label={avulsos ? 'Documentos avulsos' : 'Documentos'}
        documents={data?.data}
        error={isError && 'Erro ao carregar documentos.'}
        showDossieColumn={!avulsos}
        usaClasse={usaClasse}
        emptyTitle={tituloVazio(avulsos, restringe)}
        emptySuggestions={sugestoes(avulsos, restringe)}
      />

      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={avulsos ? ['documento avulso', 'documentos avulsos'] : ['documento', 'documentos']}
        />
      )}
    </>
  );
}
