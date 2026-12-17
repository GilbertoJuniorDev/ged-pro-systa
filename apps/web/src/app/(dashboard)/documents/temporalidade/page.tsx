import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { TemporalidadePageClient } from './_components/temporalidade-page-client';

export const metadata: Metadata = {
  title: 'Temporalidade — GED Pro',
};

export default function TemporalidadePage() {
  return (
    <SomenteGed>
      <TemporalidadePageClient />
    </SomenteGed>
  );
}
