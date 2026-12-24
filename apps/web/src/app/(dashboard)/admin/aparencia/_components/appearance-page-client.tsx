'use client';

import { Spinner } from '@/components/ui/spinner';
import { Tabs } from '@/components/ui/tabs';
import { useAdminAppearance } from '@/hooks/use-appearance';
import type { LogoScope } from '@/lib/appearance';
import { AppearanceForm } from './appearance-form';

const TABS = [
  { value: 'system', label: 'Sistema', href: '/admin/aparencia' },
  { value: 'portal', label: 'Portal', href: '/admin/aparencia?aba=portal' },
] as const;

const DESCRIPTION: Readonly<Record<LogoScope, string>> = {
  system: 'Cores e Logos da área de trabalho e da tela de login.',
  portal: 'Cores, Logos e textos do Portal público, independentes dos do Sistema.',
};

export function AppearancePageClient({ scope }: { readonly scope: LogoScope }) {
  const { data, isError } = useAdminAppearance(scope);

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-foreground">Aparência</h2>
        <p className="text-muted-foreground">{DESCRIPTION[scope]}</p>
      </div>

      <Tabs items={TABS} active={scope} className="mb-6" />

      {data ? (
        <AppearanceForm key={scope} scope={scope} saved={data} />
      ) : isError ? (
        <p className="py-4 text-sm text-danger">
          Não foi possível carregar a aparência salva. Recarregue a página para tentar de novo.
        </p>
      ) : (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      )}
    </main>
  );
}
