import type { Metadata } from 'next';
import { ABA_AVALIACAO, type AbaAvaliacao } from '@ged/types';
import { SomenteGed } from '@/components/layout/somente-ged';
import { AvaliacaoPageClient } from './_components/avaliacao-page-client';

export const metadata: Metadata = {
  title: 'Avaliação',
};

const ABA_DO_ENDERECO: Readonly<Record<string, AbaAvaliacao>> = {
  recolhimento: ABA_AVALIACAO.RECOLHIMENTO,
  enviados: ABA_AVALIACAO.ENVIADOS,
};

interface Props {
  readonly searchParams: Promise<{ readonly aba?: string | string[] }>;
}

export default async function AvaliacaoPage({ searchParams }: Props) {
  const { aba } = await searchParams;
  return (
    <SomenteGed>
      <AvaliacaoPageClient aba={ABA_DO_ENDERECO[String(aba)] ?? ABA_AVALIACAO.ELIMINACAO} />
    </SomenteGed>
  );
}
