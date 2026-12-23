'use client';

import { useState } from 'react';
import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import type { PermissionDto } from '@/types';
import { usePermissionsManagement, useDeletePermission } from '@/hooks/use-permission-management';
import { useModoUso } from '@/hooks/use-modo-uso';
import { permissionLabel } from '@/lib/permission-labels';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { EditPermissaoDialog } from './edit-permissao-dialog';

export function PermissaoList() {
  const { data: permissoes, isError } = usePermissionsManagement();
  const { modoUso } = useModoUso();
  const rotulo = (p: PermissionDto) => permissionLabel(p.nome, p.descricao, modoUso);
  const deletePermissao = useDeletePermission();
  const [editTarget, setEditTarget] = useState<PermissionDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PermissionDto | null>(null);

  return (
    <>
      <ListTable
        label="Permissões"
        columns={[
          { header: 'Nome', cell: (p) => rotulo(p).label },
          {
            header: 'Módulo',
            cell: (p) =>
              p.modulo ? (
                <span className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
                  {p.modulo.nome}
                </span>
              ) : (
                '—'
              ),
          },
          { header: 'Descrição', cell: (p) => rotulo(p).description },
          { header: 'Criada em', cell: (p) => new Date(p.createdAt).toLocaleDateString('pt-BR') },
        ]}
        rows={permissoes}
        rowKey={(p) => p.id}
        rowLabel={(p) => rotulo(p).label}
        error={isError && 'Erro ao carregar permissões.'}
        empty={{
          icon: <KeyRound className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhuma permissão cadastrada.',
        }}
        actions={(p) => [
          { label: 'Editar', icon: Pencil, onSelect: () => setEditTarget(p) },
          { label: 'Remover', icon: Trash2, tone: 'danger', onSelect: () => setDeleteTarget(p) },
        ]}
      />

      {editTarget && (
        <EditPermissaoDialog
          permissao={editTarget}
          onClose={() => setEditTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Remover permissão?"
          description={
            <>
              A permissão <span className="font-medium text-foreground">&quot;{deleteTarget.nome}&quot;</span> será removida e todos
              os usuários perderão este acesso.
            </>
          }
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={deletePermissao.isPending}
          onConfirm={() => deletePermissao.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) })}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}
