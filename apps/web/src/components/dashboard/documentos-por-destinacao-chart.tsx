'use client';

import Link from 'next/link';
import { Archive } from 'lucide-react';
import { DESTINACAO_FINAL } from '@ged/types';
import type { DashboardDestinacaoFinalCounts } from '@ged/types';
import { DESTINACAO_LABEL } from '@/components/admin/plano-classificacao/plano-classificacao-labels';
import { usePermissions } from '@/hooks/use-permissions';
import { BarList } from './bar-list';
import { ChartCard } from './chart-card';
import { FILA_CLASSIFICAR } from './fila-classificar';

const TITULO = 'Documentos por destinação final';

interface DocumentosPorDestinacaoChartProps {
  readonly data: DashboardDestinacaoFinalCounts;
  readonly totalDocumentos: number;
  /** O total da fila Classificar documentos, que o atalho abre: Dossiês e documentos avulsos. */
  readonly itensSemClasse: number;
}

export function DocumentosPorDestinacaoChart({
  data,
  totalDocumentos,
  itensSemClasse,
}: DocumentosPorDestinacaoChartProps) {
  const comDestinacao = data.guardaPermanente + data.eliminacao;
  const rows = [
    {
      key: DESTINACAO_FINAL.GUARDA_PERMANENTE,
      label: DESTINACAO_LABEL.GUARDA_PERMANENTE,
      value: data.guardaPermanente,
    },
    { key: DESTINACAO_FINAL.ELIMINACAO, label: DESTINACAO_LABEL.ELIMINACAO, value: data.eliminacao },
  ];

  return (
    <ChartCard
      title={TITULO}
      icon={Archive}
      empty={comDestinacao === 0 && 'Nenhum documento com destinação definida.'}
      note={<ForaDoGrafico documentos={totalDocumentos - comDestinacao} itensSemClasse={itensSemClasse} />}
    >
      <BarList label={TITULO} rows={rows} />
    </ChartCard>
  );
}

interface ForaDoGraficoProps {
  /** Sem Classe, ou com Classe sem Temporalidade. */
  readonly documentos: number;
  readonly itensSemClasse: number;
}

// Duas contas diferentes, cada uma com a sua unidade: um Dossiê na fila pode ter vários documentos.
function ForaDoGrafico({ documentos, itensSemClasse }: ForaDoGraficoProps) {
  const { hasModuleAccess, hasPermission } = usePermissions();
  if (documentos === 0 && itensSemClasse === 0) return null;
  const abreFila = hasModuleAccess('documentos') && hasPermission(FILA_CLASSIFICAR.permissao);

  return (
    <div className="mt-5 space-y-1 border-t border-border pt-4 text-sm text-muted-foreground">
      {documentos > 0 && (
        <p>
          {documentos === 1
            ? '1 documento sem destinação definida não aparece neste gráfico.'
            : `${documentos.toLocaleString('pt-BR')} documentos sem destinação definida não aparecem neste gráfico.`}
        </p>
      )}
      {itensSemClasse > 0 && (
        <p>
          {itensSemClasse === 1 ? '1 item' : `${itensSemClasse.toLocaleString('pt-BR')} itens`} sem Classe na fila
          (Dossiês e documentos avulsos).{' '}
          {abreFila && (
            <Link
              href={FILA_CLASSIFICAR.href}
              className="rounded-control font-medium whitespace-nowrap text-primary underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Classificar agora
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
