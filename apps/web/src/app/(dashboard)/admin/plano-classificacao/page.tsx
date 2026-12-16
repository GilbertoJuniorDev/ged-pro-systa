import type { Metadata } from 'next';
import { PlanoClassificacaoPageClient } from '@/components/admin/plano-classificacao/plano-classificacao-page-client';

export const metadata: Metadata = {
  title: 'Plano de Classificação — GED Pro',
};

export default function AdminPlanoClassificacaoPage() {
  return <PlanoClassificacaoPageClient />;
}
