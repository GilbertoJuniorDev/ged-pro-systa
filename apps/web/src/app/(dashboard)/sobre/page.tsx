import type { Metadata } from 'next';
import { COPYRIGHT_NOTICE, PRODUCT_NAME } from '@ged/types';
import { SystemVersionLink } from './_components/system-version-link';
import { VersionCard } from './_components/version-card';
import { SupportCard } from './_components/support-card';
import { ChangelogCard } from './_components/changelog-card';

export const metadata: Metadata = {
  title: 'Sobre o Sistema',
};

export default function SobrePage() {
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Sobre o Sistema</h2>
          <p className="text-muted-foreground">Versão, suporte e histórico de atualizações do {PRODUCT_NAME}.</p>
        </div>
        <SystemVersionLink />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        <VersionCard />
        <SupportCard />
        <ChangelogCard />
      </div>

      <footer className="mt-8 text-xs text-muted-foreground">{COPYRIGHT_NOTICE}</footer>
    </main>
  );
}
