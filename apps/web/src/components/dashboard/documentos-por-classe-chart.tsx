import { FolderTree } from 'lucide-react';
import type { DashboardClasseCount } from '@ged/types';
import { agruparMenores } from './agrupar-menores';
import { BarList } from './bar-list';
import { ChartCard } from './chart-card';

const TITULO = 'Documentos por Classe';

interface DocumentosPorClasseChartProps {
  readonly data: readonly DashboardClasseCount[];
  readonly semClasse: number;
}

export function DocumentosPorClasseChart({ data, semClasse }: DocumentosPorClasseChartProps) {
  const classes = data.map(({ classeId, codigo, nome, total }) => ({
    key: classeId,
    label: `${codigo} — ${nome}`,
    value: total,
  }));
  const rows = [
    ...agruparMenores(classes, 'Classes'),
    ...(semClasse > 0 ? [{ key: 'sem-classe', label: 'Sem Classe', value: semClasse, neutral: true }] : []),
  ];

  return (
    <ChartCard
      title={TITULO}
      icon={FolderTree}
      className="lg:col-span-2"
      empty={rows.length === 0 && 'Nenhum documento por Classe neste departamento.'}
    >
      <BarList label={TITULO} rows={rows} />
    </ChartCard>
  );
}
