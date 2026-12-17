'use client';

import { useState } from 'react';
import type { TipoDocumentalDto } from '@/types';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  useDeleteTipoDocumental,
  useTiposDocumentais,
  useUpdateTipoDocumental,
} from '@/hooks/use-tipos-documentais';
import { TipoDocumentalFormDialog } from './tipo-documental-form-dialog';
import { TiposDocumentaisTable } from './tipos-documentais-table';

/** Cadastro de Tipos documentais (Configurações): lista, cadastra, edita, desativa e exclui. */
export function TiposDocumentaisAdmin() {
  const { data: tipos, isLoading, isError } = useTiposDocumentais();
  const update = useUpdateTipoDocumental();
  const remove = useDeleteTipoDocumental();
  // `null` = cadastro novo; `undefined` = diálogo fechado.
  const [formTarget, setFormTarget] = useState<TipoDocumentalDto | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<TipoDocumentalDto | null>(null);

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Tipos documentais</h2>
          <p className="text-muted-foreground">
            Lista controlada escolhida ao Protocolar (Ofício, Contrato, Ata…). Desative um tipo
            para tirá-lo da escolha sem afetar os documentos que já o usam.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormTarget(null)}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-medium rounded-xl transition-colors self-start sm:self-auto"
        >
          Novo Tipo documental
        </button>
      </div>

      {isError ? (
        <p className="text-danger text-sm py-4">Erro ao carregar os Tipos documentais.</p>
      ) : (
        <TiposDocumentaisTable
          tipos={tipos}
          isLoading={isLoading}
          alternandoStatus={update.isPending}
          onEditar={setFormTarget}
          onAlternarStatus={(tipo) =>
            update.mutate({ id: tipo.id, payload: { isActive: !tipo.isActive } })
          }
          onExcluir={setDeleteTarget}
        />
      )}

      {formTarget !== undefined && (
        <TipoDocumentalFormDialog
          tipo={formTarget ?? undefined}
          onClose={() => setFormTarget(undefined)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Excluir Tipo documental?"
          description={`"${deleteTarget.nome}" será excluído. Um tipo já usado por documentos não pode ser excluído — desative-o.`}
          confirmLabel="Excluir"
          pendingLabel="Excluindo…"
          tone="danger"
          isPending={remove.isPending}
          onConfirm={() => remove.mutate(deleteTarget.id, { onSettled: () => setDeleteTarget(null) })}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </main>
  );
}
