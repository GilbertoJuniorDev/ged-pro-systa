import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { TransferenciasPageClient } from './_components/transferencias-page-client';

export const metadata: Metadata = {
  title: 'Transferências — GED Pro',
};

export default function TransferenciasPage() {
  return (
    <SomenteGed>
      <TransferenciasPageClient />
    </SomenteGed>
  );
}
