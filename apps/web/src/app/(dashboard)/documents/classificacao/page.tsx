import type { Metadata } from 'next';
import { MODO_USO } from '@ged/types';
import { PlanoClassificacaoPageClient } from '@/components/admin/plano-classificacao/plano-classificacao-page-client';
import { auth } from '@/lib/auth';

/** No RED a mesma tela se chama Categorias. */
export async function generateMetadata(): Promise<Metadata> {
  const session = await auth();
  return { title: session?.user?.modoUso === MODO_USO.RED ? 'Categorias' : 'Plano de Classificação' };
}

// Endereço único do Plano. Fica em /documents porque quem não é administrador também o abre.
export default function ClassificacaoPage() {
  return <PlanoClassificacaoPageClient />;
}
