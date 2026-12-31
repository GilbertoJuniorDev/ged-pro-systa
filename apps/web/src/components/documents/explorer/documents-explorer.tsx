'use client';

import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useDossie } from '@/hooks/use-dossies';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { Skeleton } from '@/components/ui/skeleton';
import { ArquivosList } from '../arquivos/arquivos-list';
import { AvisoDepartamentoInativo } from '../aviso-departamento-inativo';
import { AvisoOutroDepartamento } from '../aviso-outro-departamento';
import { ArquivoPanel } from './arquivo-panel';
import { AvulsosPanel } from './avulsos-panel';
import { DocumentosGuardados } from './conteudo-guardado';
import { DocumentsList } from './documents-list';
import { DossieDocumentsPanel } from './dossie-documents-panel';
import { DossiesList } from './dossies-list';
import { ExplorerSearch } from './explorer-search';
import { ExplorerTabs } from './explorer-tabs';

export function DocumentsExplorer() {
  const { params, mode } = useExplorerParams();
  const { departmentId } = useActiveDepartment();
  const nomeDoDepartamento = useDepartmentName();
  const { data: dossie, isLoading: carregandoDossie } = useDossie(params.dossie);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Sem departamento em que trabalhar, só o próprio item abre. */}
        {departmentId && <ExplorerTabs active={params.view} />}
        <ExplorerSearch />
      </div>

      {mode === 'dossie-drill' && params.dossie ? (
        carregandoDossie ? (
          <Skeleton className="h-40 w-full" />
        ) : dossie?.departamentoInativo ? (
          <>
            <AvisoDepartamentoInativo item="Este dossiê" departamento={nomeDoDepartamento(dossie.departamentoId)} />
            <DocumentosGuardados dossieId={dossie.id} />
          </>
        ) : dossie && dossie.departamentoId !== departmentId ? (
          <>
            <AvisoOutroDepartamento item="Este dossiê" departamento={nomeDoDepartamento(dossie.departamentoId)} />
            <DocumentosGuardados dossieId={dossie.id} />
          </>
        ) : (
          <DossieDocumentsPanel dossieId={params.dossie} />
        )
      ) : mode === 'arquivo-drill' && params.arquivo ? (
        <ArquivoPanel arquivoId={params.arquivo} />
      ) : params.view === 'dossies' ? (
        <DossiesList />
      ) : params.view === 'documentos' ? (
        <DocumentsList />
      ) : params.view === 'avulsos' ? (
        <AvulsosPanel />
      ) : (
        <ArquivosList />
      )}
    </div>
  );
}
