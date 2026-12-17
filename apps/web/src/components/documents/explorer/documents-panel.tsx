'use client';

import type { NivelAcesso, DocumentFase } from '@/types';
import { useDocuments } from '@/hooks/use-documents';
import { useDepartmentFilter } from '@/hooks/use-department-filter';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useModoUso } from '@/hooks/use-modo-uso';
import { FASE_LABEL } from '@/lib/fases';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Pagination } from '@/components/ui/pagination';
import { DocumentsTable } from './documents-table';
import { ClasseFilter } from '../classe-filter';

const PAGE_LIMIT = 20;

const FASE_OPTIONS: ComboboxOption[] = [
  { value: '', label: 'Todas as fases' },
  ...Object.entries(FASE_LABEL).map(([value, label]) => ({ value, label })),
];

const NIVEL_ACESSO_OPTIONS: ComboboxOption[] = [
  { value: '', label: 'Todos os níveis de acesso' },
  { value: 'PUBLICO', label: 'Público' },
  { value: 'RESTRITO', label: 'Restrito' },
  { value: 'SIGILOSO', label: 'Sigiloso' },
];

export function DocumentsPanel() {
  const { params, setParams } = useExplorerParams();
  // No RED não há Fase: o filtro some e um `fase` residual na URL é ignorado.
  const { isGed } = useModoUso();
  const fase = isGed && params.fase ? params.fase : undefined;
  const { isAdmin, options: departmentOptions, nomeById } = useDepartmentFilter(
    params.depto,
    (v) => setParams({ depto: v, page: undefined }),
  );

  const { data, isLoading, isError } = useDocuments({
    departamentoId: params.depto || undefined,
    fase: fase as DocumentFase | undefined,
    nivelAcesso: (params.conf || undefined) as NivelAcesso | undefined,
    classeId: params.classe || undefined,
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });

  if (isError) {
    return <p className="py-4 text-sm text-danger">Erro ao carregar documentos.</p>;
  }

  const documentos = data?.data ?? [];
  const total = data?.total ?? 0;
  const filtersActive = Boolean(params.q) || Boolean(params.depto) || Boolean(fase) || Boolean(params.conf) || Boolean(params.classe);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-56">
          <Combobox
            value={params.depto}
            onValueChange={(v) => setParams({ depto: v, page: undefined })}
            options={departmentOptions}
            placeholder="Todos os departamentos"
            disabled={!isAdmin}
          />
        </div>
        {isGed && (
          <div className="w-48">
            <Combobox
              value={params.fase}
              onValueChange={(v) => setParams({ fase: v, page: undefined })}
              options={FASE_OPTIONS}
              placeholder="Todas as fases"
            />
          </div>
        )}
        <div className="w-56">
          <Combobox
            value={params.conf}
            onValueChange={(v) => setParams({ conf: v, page: undefined })}
            options={NIVEL_ACESSO_OPTIONS}
            placeholder="Todos os níveis de acesso"
          />
        </div>
        <div className="w-64">
          <ClasseFilter value={params.classe} onChange={(v) => setParams({ classe: v, page: undefined })} />
        </div>
      </div>

      <DocumentsTable
        documents={documentos}
        isLoading={isLoading}
        departamentoNomeById={nomeById}
        emptyTitle={
          filtersActive
            ? 'Nenhum documento encontrado com os filtros atuais.'
            : 'Nenhum documento encontrado.'
        }
        emptySuggestions={
          filtersActive
            ? ['Verifique a ortografia', 'Remova algum filtro']
            : ['Faça o upload do primeiro documento para começar.']
        }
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
