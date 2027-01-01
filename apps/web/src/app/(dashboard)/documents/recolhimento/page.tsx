import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { RecolhimentoPageClient } from './_components/recolhimento-page-client';

export const metadata: Metadata = {
  title: 'Recolhimento',
};

export default function RecolhimentoPage() {
  return (
    <SomenteGed>
      <RecolhimentoPageClient />
    </SomenteGed>
  );
}
