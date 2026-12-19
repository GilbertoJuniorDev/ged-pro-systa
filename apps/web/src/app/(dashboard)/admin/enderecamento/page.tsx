import type { Metadata } from 'next';
import { EnderecamentoPageClient } from '@/components/admin/enderecamento/enderecamento-page-client';

export const metadata: Metadata = {
  title: 'Endereçamento',
};

export default function AdminEnderecamentoPage() {
  return <EnderecamentoPageClient />;
}
