'use client';

import { useEffect, useState } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useArquivo } from '@/hooks/use-arquivos';
import { useDossie } from '@/hooks/use-dossies';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { arquivoEhDoDepartamento } from '@/lib/arquivos';
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { ExplorerTabs } from './explorer-tabs';
import { ArquivosPanel } from './arquivos-panel';
import { ArquivoDossiesPanel } from './arquivo-dossies-panel';
import { DossiesPanel } from './dossies-panel';
import { DossieDocumentsPanel } from './dossie-documents-panel';
import { DocumentsList } from './documents-list';
import { AvulsosPanel } from './avulsos-panel';
import { OutroDepartamentoNotice } from './outro-departamento-notice';

export function DocumentsExplorer() {
  const { params, mode, setParams } = useExplorerParams();
  const [searchInput, setSearchInput] = useState(params.q);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  // URL search term changed elsewhere (tab switch, browser back), or an item was opened before
  // the typed text reached the URL — resync the input.
  useEffect(() => {
    setSearchInput(params.q);
  }, [params.q, params.arquivo, params.dossie]);

  useEffect(() => {
    if (debouncedSearch !== params.q) {
      setParams({ q: debouncedSearch, page: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { departmentId = '' } = useActiveDepartment();
  const { data: arquivo, isLoading: carregandoArquivo } = useArquivo(params.arquivo);
  const { data: dossie, isLoading: carregandoDossie } = useDossie(params.dossie);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <ExplorerTabs active={params.view} />
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Buscar por nome, código…"
          className="w-full sm:max-w-xs"
        />
      </div>

      {mode === 'dossie-drill' && params.dossie ? (
        carregandoDossie ? (
          <Skeleton className="h-40 w-full" />
        ) : dossie && dossie.departamentoId !== departmentId ? (
          <OutroDepartamentoNotice item="Este dossiê" departamentoId={dossie.departamentoId} />
        ) : (
          <DossieDocumentsPanel dossieId={params.dossie} />
        )
      ) : mode === 'arquivo-drill' && params.arquivo ? (
        carregandoArquivo ? (
          <Skeleton className="h-40 w-full" />
        ) : arquivo && !arquivoEhDoDepartamento(arquivo, departmentId) ? (
          <OutroDepartamentoNotice item="Este arquivo" departamentoId={arquivo.departamentoId} />
        ) : (
          <ArquivoDossiesPanel arquivoId={params.arquivo} />
        )
      ) : params.view === 'dossies' ? (
        <DossiesPanel />
      ) : params.view === 'documentos' ? (
        <DocumentsList />
      ) : params.view === 'avulsos' ? (
        <AvulsosPanel />
      ) : (
        <ArquivosPanel />
      )}
    </div>
  );
}
