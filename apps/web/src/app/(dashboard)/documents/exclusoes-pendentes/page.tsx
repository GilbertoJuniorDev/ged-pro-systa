import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { ExclusoesPendentesPageClient } from './_components/exclusoes-pendentes-page-client';

export const metadata: Metadata = {
  title: 'Exclusões pendentes',
};

export default function ExclusoesPendentesPage() {
  return (
    <SomenteGed>
      <ExclusoesPendentesPageClient />
    </SomenteGed>
  );
}
