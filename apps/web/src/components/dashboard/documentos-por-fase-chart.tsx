import { FileStack } from 'lucide-react';
import { DOCUMENT_FASE } from '@ged/types';
import type { DashboardFaseCounts } from '@ged/types';
import { FASE_LABEL } from '@/lib/fases';
import { BarList } from './bar-list';
import { ChartCard } from './chart-card';

const TITULO = 'Documentos por fase';

/** As três Fases sempre aparecem, na ordem do ciclo de vida: zero também é informação. */
export function DocumentosPorFaseChart({ data }: { readonly data: DashboardFaseCounts }) {
  const rows = [
    { key: DOCUMENT_FASE.CORRENTE, label: FASE_LABEL.CORRENTE, value: data.corrente },
    { key: DOCUMENT_FASE.INTERMEDIARIA, label: FASE_LABEL.INTERMEDIARIA, value: data.intermediaria },
    { key: DOCUMENT_FASE.PERMANENTE, label: FASE_LABEL.PERMANENTE, value: data.permanente },
  ];

  return (
    <ChartCard
      title={TITULO}
      icon={FileStack}
      empty={rows.every(({ value }) => value === 0) && 'Nenhum documento com Fase neste departamento.'}
    >
      <BarList label={TITULO} rows={rows} />
    </ChartCard>
  );
}
