'use client';

import Link from 'next/link';
import {
  Archive,
  ArrowRightLeft,
  CalendarX,
  Files,
  HardDrive,
  Hourglass,
  Lock,
  Tags,
  Upload,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { MODO_USO } from '@ged/types';
import type { DashboardSummaryDto } from '@/types';
import { formatBytes } from '@/lib/utils';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDocuments } from '@/hooks/use-documents';
import { useDashboardAdminSummary, useDashboardSummary } from '@/hooks/use-dashboard';
import { DashboardGreeting } from './dashboard-greeting';
import { DashboardSkeleton } from './dashboard-skeleton';
import { StatCard } from './stat-card';
import type { StatCardTone } from './stat-card';
import { DocumentosPorFaseChart } from './documentos-por-fase-chart';
import { DocumentosPorNivelAcessoChart } from './documentos-por-nivel-acesso-chart';
import { DocumentosPorDestinacaoChart } from './documentos-por-destinacao-chart';
import { DocumentosPorMesChart } from './documentos-por-mes-chart';
import { DocumentosPorDepartamentoChart } from './documentos-por-departamento-chart';
import { RecentDocumentsList } from './recent-documents-list';

const RECENT_DOCUMENTS_LIMIT = 5;

/** Orchestrates the dashboard's data hooks and composes the KPI/chart/activity widgets. */
export function DashboardOverview() {
  const summaryQuery = useDashboardSummary();
  const adminSummaryQuery = useDashboardAdminSummary();
  const { departmentId } = useActiveDepartment();
  const recentDocumentsQuery = useDocuments({
    departamentoId: departmentId,
    limit: RECENT_DOCUMENTS_LIMIT,
  });

  if (summaryQuery.isLoading) {
    return <DashboardSkeleton />;
  }

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8 animate-fade-in">
      <div className="mb-8">
        <DashboardGreeting />
      </div>

      {summaryQuery.isError || !summaryQuery.data ? (
        <p className="text-danger text-sm">Erro ao carregar o resumo do dashboard.</p>
      ) : summaryQuery.data.totalDocumentos === 0 ? (
        <EmptyState />
      ) : (
        <DashboardContent summary={summaryQuery.data} departamentos={adminSummaryQuery.data} />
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
      <p className="font-medium text-foreground">Nenhum documento cadastrado ainda</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Envie o primeiro documento para começar a ver estatísticas e gráficos aqui.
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

interface DashboardContentProps {
  readonly summary: DashboardSummaryDto;
  readonly departamentos: ReturnType<typeof useDashboardAdminSummary>['data'];
}

interface Kpi {
  readonly title: string;
  readonly value: string | number;
  readonly icon: LucideIcon;
  readonly tone: StatCardTone;
  readonly hint?: string;
}

/** KPIs do Modo de uso ativo: no RED não há Fase, prazo nem Destinação. */
function kpisDoModo(summary: DashboardSummaryDto): Kpi[] {
  const comuns: Kpi[] = [
    { title: 'Arquivos', value: summary.totalArquivos, icon: Archive, tone: 'secondary' },
    { title: 'Documentos', value: summary.totalDocumentos, icon: Files, tone: 'primary' },
    {
      title: 'Armazenamento',
      value: formatBytes(summary.armazenamentoTotalBytes),
      icon: HardDrive,
      tone: 'info',
    },
  ];

  if (summary.modoUso === MODO_USO.RED) {
    return [
      ...comuns,
      {
        title: 'Vencidos',
        value: summary.documentosVencidos,
        icon: CalendarX,
        tone: summary.documentosVencidos > 0 ? 'danger' : 'success',
        hint: 'Validade expirada',
      },
      {
        title: 'Confidenciais',
        value: summary.documentosConfidenciais,
        icon: Lock,
        tone: 'warning',
        hint: 'Restritos e Sigilosos',
      },
    ];
  }

  return [
    ...comuns,
    {
      title: 'Pendentes de classificação',
      value: summary.itensPendentesClassificacao,
      icon: Tags,
      tone: summary.itensPendentesClassificacao > 0 ? 'warning' : 'success',
      hint: 'Dossiês e documentos avulsos sem Classe',
    },
    {
      title: 'Aptos para transferência',
      value: summary.documentosAptosTransferencia,
      icon: ArrowRightLeft,
      tone: summary.documentosAptosTransferencia > 0 ? 'warning' : 'success',
      hint: 'Prazo da fase corrente cumprido',
    },
    {
      title: 'Aguardando destinação',
      value: summary.documentosAguardandoDestinacao,
      icon: Hourglass,
      tone: summary.documentosAguardandoDestinacao > 0 ? 'warning' : 'success',
      hint: 'Prazo da fase intermediária cumprido',
    },
  ];
}

function DashboardContent({ summary, departamentos }: DashboardContentProps) {
  return (
    <>
      <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {kpisDoModo(summary).map((kpi, index) => (
          <div
            key={kpi.title}
            className="animate-slide-up"
            style={{ animationDelay: `${index * 75}ms` }}
          >
            <StatCard {...kpi} />
          </div>
        ))}
      </div>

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
    </>
  );
}
