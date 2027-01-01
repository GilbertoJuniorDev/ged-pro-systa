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
          Dossiês e Documentos avulsos na Fase Corrente, à espera da transferência para a
          Intermediária. Um Dossiê fica apto quando todos os seus documentos cumprem o prazo; antes
          disso, a transferência exige justificativa. Sem Classe, o item não tem prazo e não pode ser
          transferido.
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
