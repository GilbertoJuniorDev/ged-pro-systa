'use client';

import type { AbaAvaliacao } from '@ged/types';
import { usePermissions } from '@/hooks/use-permissions';
import { AbasDaAvaliacao } from '@/components/gestao-documental/avaliacao/abas-da-avaliacao';
import { ListaDaAvaliacao } from '@/components/gestao-documental/avaliacao/lista-da-avaliacao';
import { EmptyState } from '@/components/ui/empty-state';

export function AvaliacaoPageClient({ aba }: { readonly aba: AbaAvaliacao }) {
  const { temNoDepartamento } = usePermissions();

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-foreground">Avaliação</h2>
        <p className="text-muted-foreground">
          Dossiês e Documentos avulsos que cumpriram os prazos e aguardam a decisão sobre a
          Destinação. O que for avaliado segue para Eliminação ou Recolhimento, e a decisão pode ser
          trocada até lá.
        </p>
      </div>

      {temNoDepartamento('TRANSFERIR_RECOLHER') ? (
        <>
          <AbasDaAvaliacao aba={aba} />
          {/* Outra aba começa na primeira página e sem seleção. */}
          <ListaDaAvaliacao key={aba} aba={aba} />
        </>
      ) : (
        <EmptyState title="Você não tem permissão para avaliar documentos." />
      )}
    </main>
  );
}
