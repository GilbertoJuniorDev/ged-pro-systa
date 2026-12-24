import { ShieldAlert } from 'lucide-react';
import { NIVEL_ACESSO } from '@ged/types';
import type { DashboardNivelAcessoCounts } from '@ged/types';
import { NIVEL_ACESSO_LABEL } from '@/components/documents/nivel-acesso-badge';
import { BarList } from './bar-list';
import { ChartCard } from './chart-card';

const TITULO = 'Documentos por nível de acesso';

export function DocumentosPorNivelAcessoChart({ data }: { readonly data: DashboardNivelAcessoCounts }) {
  const rows = [
    { key: NIVEL_ACESSO.PUBLICO, label: NIVEL_ACESSO_LABEL.PUBLICO, value: data.publico },
    { key: NIVEL_ACESSO.RESTRITO, label: NIVEL_ACESSO_LABEL.RESTRITO, value: data.restrito },
    { key: NIVEL_ACESSO.SIGILOSO, label: NIVEL_ACESSO_LABEL.SIGILOSO, value: data.sigiloso },
  ];

  return (
    <ChartCard
      title={TITULO}
      icon={ShieldAlert}
      empty={rows.every(({ value }) => value === 0) && 'Nenhum documento com nível de acesso neste departamento.'}
    >
      <BarList label={TITULO} rows={rows} />
    </ChartCard>
  );
}
