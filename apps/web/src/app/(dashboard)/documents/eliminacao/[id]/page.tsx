import type { Metadata } from 'next';
import { SomenteGed } from '@/components/layout/somente-ged';
import { ListagemPageClient } from './_components/listagem-page-client';

export const metadata: Metadata = {
  title: 'Listagem de eliminação',
};

interface Props {
  readonly params: Promise<{ readonly id: string }>;
}

export default async function ListagemPage({ params }: Props) {
  const { id } = await params;
  return (
    <SomenteGed>
      <ListagemPageClient id={id} />
    </SomenteGed>
  );
}
