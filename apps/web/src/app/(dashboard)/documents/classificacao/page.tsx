import type { Metadata } from 'next';
import { PlanoClassificacaoPageClient } from '@/components/admin/plano-classificacao/plano-classificacao-page-client';

export const metadata: Metadata = {
  title: 'Plano de Classificação',
};

// Endereço único do Plano. Fica em /documents porque quem não é administrador também o abre.
export default function ClassificacaoPage() {
  return <PlanoClassificacaoPageClient />;
}
