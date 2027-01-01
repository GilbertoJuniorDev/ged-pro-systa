'use client';

import { Tabs } from '@/components/ui/tabs';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { ComissaoSection } from './comissao-section';
import { CompanyData } from './company-data';
import { ModoUsoSection } from './modo-uso-section';

const TABS = [
  { value: 'dados', label: 'Dados da empresa', href: '/admin/empresa' },
  { value: 'modo-uso', label: 'Modo de uso', href: '/admin/empresa?aba=modo-uso' },
  { value: 'comissao', label: 'Comissão de avaliação', href: '/admin/empresa?aba=comissao' },
] as const;

export type AbaDaEmpresa = (typeof TABS)[number]['value'];

export function CompanyPageClient({ aba }: { readonly aba: AbaDaEmpresa }) {
  // Quem só troca o Modo de uso abre a tela, mas não os dados da empresa.
  const veDados = usePermissions().temNaEmpresa('EDITAR_CONFIGURACOES');
  // A Comissão avalia a Eliminação, que só existe no GED.
  const { isGed } = useModoUso();
  const abas = isGed ? TABS : TABS.filter(({ value }) => value !== 'comissao');
  const pedida = abas.some(({ value }) => value === aba) ? aba : 'dados';
  const ativa = veDados ? pedida : 'modo-uso';

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Empresa e modo de uso</h1>
        <p className="text-muted-foreground">Dados da empresa assinante e forma de uso do sistema.</p>
      </div>

      {veDados && <Tabs items={abas} active={ativa} className="mb-6" />}

      {ativa === 'dados' && <CompanyData />}
      {ativa === 'modo-uso' && <ModoUsoSection />}
      {ativa === 'comissao' && <ComissaoSection />}
    </main>
  );
}
