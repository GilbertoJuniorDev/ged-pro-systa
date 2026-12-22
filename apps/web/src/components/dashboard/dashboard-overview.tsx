'use client';

import Link from 'next/link';
import { Files, Upload } from 'lucide-react';
import { MODO_USO } from '@ged/types';
import type { DashboardSummaryDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDocuments } from '@/hooks/use-documents';
import { useDashboardAdminSummary, useDashboardSummary } from '@/hooks/use-dashboard';
import { DashboardGreeting } from './dashboard-greeting';
import { DashboardIndicadores } from './dashboard-indicadores';
import { DashboardSkeleton } from './dashboard-skeleton';
import { DocumentosPorFaseChart } from './documentos-por-fase-chart';
import { DocumentosPorNivelAcessoChart } from './documentos-por-nivel-acesso-chart';
import { DocumentosPorDestinacaoChart } from './documentos-por-destinacao-chart';
import { DocumentosPorMesChart } from './documentos-por-mes-chart';
import { DocumentosPorDepartamentoChart } from './documentos-por-departamento-chart';
import { RecentDocumentsList } from './recent-documents-list';

const RECENT_DOCUMENTS_LIMIT = 5;

/** Orchestrates the dashboard's data hooks and composes the KPI/chart/activity widgets. */
export function DashboardOverview() {
  const { departmentId } = useActiveDepartment();
  const summaryQuery = useDashboardSummary(departmentId);
  const adminSummaryQuery = useDashboardAdminSummary();
  const recentDocumentsQuery = useDocuments({
    departamentoId: departmentId,
    limit: RECENT_DOCUMENTS_LIMIT,
  });

  if (summaryQuery.isPending) {
    return <DashboardSkeleton />;
  }

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8 animate-fade-in">
      <div className="mb-8">
        <DashboardGreeting />
      </div>

      {summaryQuery.isError || !summaryQuery.data ? (
        <p className="text-danger text-sm">Erro ao carregar o resumo do dashboard.</p>
      ) : (
        <>
          <DashboardIndicadores resumo={summaryQuery.data} />
          {summaryQuery.data.totalDocumentos === 0 ? (
            <EmptyState />
          ) : (
            <DashboardCharts summary={summaryQuery.data} departamentos={adminSummaryQuery.data} />
          )}
        </>
      )}

      <div className="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <h3 className="mb-4 font-bold text-foreground">Documentos Recentes</h3>
        <RecentDocumentsList
          documents={recentDocumentsQuery.data?.data ?? []}
          isLoading={recentDocumentsQuery.isLoading}
          isError={recentDocumentsQuery.isError}
        />
      </div>
    </main>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border py-16 text-center">
      <Files className="h-10 w-10 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <p className="font-medium text-foreground">Nenhum documento neste departamento ainda</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Protocole o primeiro documento para ver os gráficos aqui.
      </p>
      <Link
        href="/documents/upload"
        className="mt-2 inline-flex items-center gap-2 rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
      >
        <Upload className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Protocolar documento
      </Link>
    </div>
  );
}

interface DashboardChartsProps {
  readonly summary: DashboardSummaryDto;
  readonly departamentos: ReturnType<typeof useDashboardAdminSummary>['data'];
}

function DashboardCharts({ summary, departamentos }: DashboardChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {summary.modoUso === MODO_USO.GED && <DocumentosPorFaseChart data={summary.documentosPorFase} />}
      <DocumentosPorNivelAcessoChart data={summary.documentosPorNivelAcesso} />
      {summary.modoUso === MODO_USO.GED && (
        <DocumentosPorDestinacaoChart data={summary.documentosPorDestinacaoFinal} />
      )}
      <DocumentosPorMesChart data={summary.documentosCriadosPorMes} />
      {departamentos && departamentos.documentosPorDepartamento.length > 0 && (
        <DocumentosPorDepartamentoChart data={departamentos.documentosPorDepartamento} />
      )}
    </div>
  );
}
