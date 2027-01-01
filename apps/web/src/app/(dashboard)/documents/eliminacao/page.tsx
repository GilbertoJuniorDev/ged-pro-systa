import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { EliminacaoPageClient } from './_components/eliminacao-page-client';

export const metadata: Metadata = {
  title: 'Eliminação',
};

export default function EliminacaoPage() {
  return (
    <SomenteGed>
      <EliminacaoPageClient />
    </SomenteGed>
  );
}
