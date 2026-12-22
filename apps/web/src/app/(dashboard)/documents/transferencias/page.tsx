import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SomenteGed } from '@/components/layout/somente-ged';
import { TransferenciasPageClient } from './_components/transferencias-page-client';
import TransferenciasLoading from './loading';

export const metadata: Metadata = {
  title: 'Transferências',
};

export default function TransferenciasPage() {
  return (
    <SomenteGed>
      <Suspense fallback={<TransferenciasLoading />}>
        <TransferenciasPageClient />
      </Suspense>
    </SomenteGed>
  );
}
