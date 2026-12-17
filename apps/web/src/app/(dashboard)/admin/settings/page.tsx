import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { BackupCard } from './_components/backup-card';
import { ActivityLogsCard } from './_components/activity-logs-card';
import { ErrorLogsCard } from './_components/error-logs-card';
import { ModulesCard } from './_components/modules-card';
import { UserPermissionsCard } from './_components/user-permissions-card';
import { PerformanceMonitor } from './_components/performance-monitor';
import { CompanyCard } from './_components/company-card';
import { SubscriptionCard } from './_components/subscription-card';
import { DepartmentsCard } from './_components/departments-card';
import { EnderecamentoCard } from './_components/enderecamento-card';
import { PlanoClassificacaoCard } from './_components/plano-classificacao-card';
import { TiposDocumentaisCard } from './_components/tipos-documentais-card';
import { SystemAppearanceCard } from './_components/system-appearance-card';
import { PortalAppearanceCard } from './_components/portal-appearance-card';

export const metadata: Metadata = {
  title: 'Configurações Admin — GED Pro',
};

export default async function AdminSettingsPage() {
  const session = await auth();
  const isSuperAdmin = session?.user?.role === 'SUPER_ADMIN';

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Configurações Administrativas</h2>
        <p className="text-muted-foreground">Gerencie a infraestrutura, integrações e segurança do sistema.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <CompanyCard />
        <SystemAppearanceCard />
        <PortalAppearanceCard />
        {isSuperAdmin && <SubscriptionCard />}
        {isSuperAdmin && <BackupCard />}
        {isSuperAdmin && <ActivityLogsCard />}
        {isSuperAdmin && <ErrorLogsCard />}
        {isSuperAdmin && <ModulesCard />}
        <DepartmentsCard />
        <EnderecamentoCard />
        <PlanoClassificacaoCard />
        <TiposDocumentaisCard />
        <UserPermissionsCard />
        <PerformanceMonitor />
      </div>
    </main>
  );
}
