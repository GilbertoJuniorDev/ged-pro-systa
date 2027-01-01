'use client';

import { usePermissions } from '@/hooks/use-permissions';
import { Listagens } from '@/components/gestao-documental/eliminacao/listagens';
import { MontarListagem } from '@/components/gestao-documental/eliminacao/montar-listagem';
import { EmptyState } from '@/components/ui/empty-state';

export function EliminacaoPageClient() {
  const { temNoDepartamento } = usePermissions();
  const monta = temNoDepartamento('MONTAR_ELIMINACAO');

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Eliminação</h2>
        <p className="text-muted-foreground">
          O que foi avaliado para Eliminação entra em uma Listagem. Ela precisa da aprovação de outra
          pessoa e, quando a empresa o exige, de um Edital de ciência, antes de ser executada.
        </p>
      </div>
      {monta || temNoDepartamento('APROVAR_ELIMINACAO') ? (
        <div className="space-y-10">
          {monta && <MontarListagem />}
          <Listagens />
        </div>
      ) : (
        <EmptyState title="Você não tem permissão para montar nem aprovar Listagens de eliminação." />
      )}
    </main>
  );
}
