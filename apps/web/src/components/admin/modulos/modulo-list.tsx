'use client';

import { useState } from 'react';
import { Boxes, Pencil, Trash2 } from 'lucide-react';
import type { ModuleDto } from '@/types';
import { useModules, useDeleteModule } from '@/hooks/use-modules';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { AtivoBadge } from '../ativo-badge';
import { EditModuloDialog } from './edit-modulo-dialog';

export function ModuloList() {
  const { data: modulos, isError } = useModules();
  const deleteModulo = useDeleteModule();
  const [editTarget, setEditTarget] = useState<ModuleDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ModuleDto | null>(null);

  return (
    <>
      <ListTable
        label="Módulos"
        columns={[
          { header: 'Nome', cell: (m) => m.nome },
          {
            header: 'Slug',
            cell: (m) => (
              <code className="rounded bg-primary-soft px-1.5 py-0.5 text-xs text-primary">{m.slug}</code>
            ),
          },
          { header: 'Descrição', cell: (m) => m.descricao ?? '—' },
          { header: 'Status', cell: (m) => <AtivoBadge isActive={m.isActive} /> },
        ]}
        rows={modulos}
        rowKey={(m) => m.id}
        rowLabel={(m) => m.nome}
        error={isError && 'Erro ao carregar módulos.'}
        empty={{
          icon: <Boxes className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum módulo cadastrado.',
          suggestions: ['Crie o primeiro módulo para começar.'],
        }}
        actions={(m) => [
          { label: 'Editar', icon: Pencil, onSelect: () => setEditTarget(m) },
          { label: 'Remover', icon: Trash2, tone: 'danger', onSelect: () => setDeleteTarget(m) },
        ]}
      />

      {editTarget && (
        <EditModuloDialog modulo={editTarget} onClose={() => setEditTarget(null)} />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Remover módulo?"
          description={
            <>
              O módulo <span className="font-medium text-foreground">&quot;{deleteTarget.nome}&quot;</span> será removido. As
              permissões associadas perderão o vínculo com este módulo.
            </>
          }
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={deleteModulo.isPending}
          onConfirm={() => deleteModulo.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) })}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}
