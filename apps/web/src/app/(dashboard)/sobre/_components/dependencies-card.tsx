'use client';

import { useAdminSystemVersion } from '@/hooks/use-system-version';
import { ListTable } from '@/components/ui/list-table';

export function DependenciesCard() {
  const { data, isError } = useAdminSystemVersion();

  return (
    <div className="rounded-card border border-border glass p-6 shadow-sm">
      <div className="flex items-center mb-6">
        <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
        </div>
        <div>
          <h3 className="text-lg font-bold text-foreground">Dependências Principais</h3>
          <p className="text-sm text-muted-foreground">Bibliotecas e licenças</p>
        </div>
      </div>

      <ListTable
        label="Dependências Principais"
        columns={[
          { header: 'Pacote', cell: (dep) => dep.name, className: 'font-mono text-xs' },
          { header: 'Versão', cell: (dep) => dep.version, align: 'center', className: 'font-mono text-xs' },
          {
            header: 'Licença',
            cell: (dep) => (
              <span className="inline-flex items-center rounded-full bg-foreground/5 px-2 py-0.5 text-xs font-medium">
                {dep.license}
              </span>
            ),
            align: 'right',
          },
        ]}
        rows={data?.dependencies}
        rowKey={(dep) => dep.name}
        rowLabel={(dep) => dep.name}
        error={isError && 'Erro ao carregar as dependências.'}
        empty={{ title: 'Nenhuma dependência informada.' }}
      />
    </div>
  );
}
