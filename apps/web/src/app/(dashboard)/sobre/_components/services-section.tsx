'use client';

import { useAuth } from '@/hooks/use-auth';
import { DependenciesCard } from './dependencies-card';
import { PerformanceMonitor } from './performance-monitor';
import { ServiceStatusCard } from './service-status-card';
import { ServiceVersionsCard } from './service-versions-card';

/**
 * O que era a tela Versão do Sistema. Só o Super Admin vê, e só para ele os cartões são montados:
 * são eles que pedem os dados, que a API também recusa aos demais.
 */
export function ServicesSection() {
  const { user } = useAuth();
  if (user?.role !== 'SUPER_ADMIN') return null;

  return (
    <section aria-labelledby="sobre-servicos" className="mt-10">
      <h2 id="sobre-servicos" className="text-xl font-bold text-foreground">
        Estado dos serviços
      </h2>
      <p className="mb-6 text-sm text-muted-foreground">
        Informações técnicas desta instância. Só o Super Admin vê esta parte.
      </p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        <ServiceStatusCard />
        <ServiceVersionsCard />
        <DependenciesCard />
        <PerformanceMonitor />
      </div>
    </section>
  );
}
