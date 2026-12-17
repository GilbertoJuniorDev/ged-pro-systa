'use client';

import { useModoUso } from '@/hooks/use-modo-uso';
import { EmptyState } from '@/components/ui/empty-state';
import { FilaClassificarDocumentos } from '@/components/documents/classificar-documentos/fila-classificar-documentos';

export function ClassificarDocumentosPageClient() {
  const { isGed } = useModoUso();

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Classificar documentos</h2>
        <p className="text-muted-foreground">
          Dossiês e Documentos avulsos sem Classe. Enquanto estiverem na fila, não contam prazo
          nem podem ser transferidos. Selecione os itens e aplique uma Classe em lote.
        </p>
      </div>
      {isGed ? (
        <FilaClassificarDocumentos />
      ) : (
        <EmptyState title="A fila Classificar documentos existe apenas no modo GED." />
      )}
    </main>
  );
}
