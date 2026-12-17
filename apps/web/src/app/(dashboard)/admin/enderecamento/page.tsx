import type { Metadata } from 'next';
import { EnderecamentoPageClient } from '@/components/admin/enderecamento/enderecamento-page-client';

export const metadata: Metadata = {
  title: 'Endereçamento — GED Pro',
};

export default function AdminEnderecamentoPage() {
  return <EnderecamentoPageClient />;
}
