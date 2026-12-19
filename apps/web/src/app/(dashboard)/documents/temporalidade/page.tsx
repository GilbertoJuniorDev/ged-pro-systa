import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { TemporalidadePageClient } from './_components/temporalidade-page-client';

export const metadata: Metadata = {
  title: 'Temporalidade',
};

export default function TemporalidadePage() {
  return (
    <SomenteGed>
      <TemporalidadePageClient />
    </SomenteGed>
  );
}
