import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { TemporalidadePageClient } from './_components/temporalidade-page-client';

export const metadata: Metadata = {
  title: 'Tabela de Temporalidade',
};

interface Props {
  readonly searchParams: Promise<{ readonly classe?: string | string[] }>;
}

/** `?classe=<id>` abre já nos prazos daquela Classe: é para onde o Plano de Classificação leva. */
export default async function TemporalidadePage({ searchParams }: Props) {
  const { classe } = await searchParams;
  return (
    <SomenteGed>
      <TemporalidadePageClient classeInicial={typeof classe === 'string' ? classe : undefined} />
    </SomenteGed>
  );
}
