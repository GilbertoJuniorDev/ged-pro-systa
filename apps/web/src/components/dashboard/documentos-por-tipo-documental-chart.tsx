import { FileType2 } from 'lucide-react';
import type { DashboardTipoDocumentalCount } from '@ged/types';
import { agruparMenores } from './agrupar-menores';
import { BarList } from './bar-list';
import { ChartCard } from './chart-card';

const TITULO = 'Documentos por Tipo documental';

interface DocumentosPorTipoDocumentalChartProps {
  readonly data: readonly DashboardTipoDocumentalCount[];
  /** Documentos antigos, protocolados antes de o Tipo documental ser obrigatório. */
  readonly semTipo: number;
}

export function DocumentosPorTipoDocumentalChart({ data, semTipo }: DocumentosPorTipoDocumentalChartProps) {
  const tipos = data.map(({ tipoDocumentalId, nome, total }) => ({
    key: tipoDocumentalId,
    label: nome,
    value: total,
  }));
  const rows = [
    ...agruparMenores(tipos, 'Tipos documentais'),
    ...(semTipo > 0
      ? [{ key: 'sem-tipo', label: 'Sem Tipo documental', value: semTipo, neutral: true }]
      : []),
  ];

  return (
    <ChartCard
      title={TITULO}
      icon={FileType2}
      className="lg:col-span-2"
      empty={rows.length === 0 && 'Nenhum documento por Tipo documental neste departamento.'}
    >
      <BarList label={TITULO} rows={rows} />
    </ChartCard>
  );
}
