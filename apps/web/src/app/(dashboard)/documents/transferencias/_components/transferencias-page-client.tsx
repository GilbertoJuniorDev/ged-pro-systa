'use client';

import { usePermissions } from '@/hooks/use-permissions';
import { TransferenciaList } from '@/components/documents/transferencia-list';
import { EmptyState } from '@/components/ui/empty-state';

export function TransferenciasPageClient() {
  const { temNoDepartamento } = usePermissions();
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Transferências</h2>
        <p className="text-muted-foreground">
          Documentos na Fase Corrente, à espera da transferência para a Intermediária. A
          transferência registra a data da mudança e, quando necessário, pode ser feita antes do
          prazo. Sem Classe, o documento não tem prazo e não pode ser transferido.
        </p>
      </div>

      {temNoDepartamento('TRANSFERIR_RECOLHER') ? (
        <TransferenciaList />
      ) : (
        <EmptyState title="Você não tem permissão para transferir documentos." />
      )}
    </main>
  );
}
