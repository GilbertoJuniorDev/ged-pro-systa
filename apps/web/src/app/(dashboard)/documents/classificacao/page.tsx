import type { Metadata } from 'next';
import { PlanoClassificacaoPageClient } from '@/components/admin/plano-classificacao/plano-classificacao-page-client';

export const metadata: Metadata = {
  title: 'Classificação — GED Pro',
};

// O Plano de Classificação é único na instância: a mesma tela do Setup, aberta pelo Acervo.
export default function ClassificacaoPage() {
  return <PlanoClassificacaoPageClient />;
}
