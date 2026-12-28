'use client';

import { Tabs } from '@/components/ui/tabs';
import { usePermissions } from '@/hooks/use-permissions';
import { CompanyData } from './company-data';
import { ModoUsoSection } from './modo-uso-section';

const TABS = [
  { value: 'dados', label: 'Dados da empresa', href: '/admin/empresa' },
  { value: 'modo-uso', label: 'Modo de uso', href: '/admin/empresa?aba=modo-uso' },
] as const;

export function CompanyPageClient({ aba }: { readonly aba: (typeof TABS)[number]['value'] }) {
  // Quem só troca o Modo de uso abre a tela, mas não os dados da empresa.
  const veDados = usePermissions().temNaEmpresa('EDITAR_CONFIGURACOES');

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Empresa e modo de uso</h1>
        <p className="text-muted-foreground">Dados da empresa assinante e forma de uso do sistema.</p>
      </div>

      {veDados && <Tabs items={TABS} active={aba} className="mb-6" />}

      {veDados && aba === 'dados' ? <CompanyData /> : <ModoUsoSection />}
    </main>
  );
}
