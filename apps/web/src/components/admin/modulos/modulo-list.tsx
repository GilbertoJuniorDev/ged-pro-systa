'use client';

import { useState } from 'react';
import type { ModuleDto } from '@/types';
import { useModules, useDeleteModule } from '@/hooks/use-modules';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EditModuloDialog } from './edit-modulo-dialog';

function SkeletonRow() {
  return (
    <tr className="border-b border-border">
      {Array.from({ length: 5 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 rounded bg-border animate-pulse" style={{ width: i === 1 ? '40%' : '70%' }} />
        </td>
      ))}
    </tr>
  );
}

export function ModuloList() {
  const { data: modulos, isLoading, isError } = useModules();
  const deleteModulo = useDeleteModule();
  const [editTarget, setEditTarget] = useState<ModuleDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ModuleDto | null>(null);

  if (isError) {
    return <p className="text-danger text-sm py-4">Erro ao carregar módulos.</p>;
  }

  return (
    <>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-foreground/5">
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Nome</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Slug</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Descrição</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading
              ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />)
              : modulos?.length === 0
                ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      Nenhum módulo cadastrado. Crie o primeiro módulo para começar.
                    </td>
                  </tr>
                )
                : modulos?.map((m) => (
                  <tr key={m.id} className="hover:bg-foreground/5 transition-colors">
                    <td className="px-4 py-3 text-foreground font-medium">{m.nome}</td>
                    <td className="px-4 py-3">
                      <code className="text-xs text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                        {m.slug}
                      </code>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{m.descricao ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          m.isActive
                            ? 'bg-surface ring-1 ring-inset ring-success/40 text-success'
                            : 'bg-foreground/10 text-muted-foreground'
                        }`}
                      >
                        {m.isActive ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setEditTarget(m)}
                          className="px-3 py-1 text-xs text-primary hover:text-primary-hover border border-primary/40 hover:border-primary rounded-pill transition-colors"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => setDeleteTarget(m)}
                          className="px-3 py-1 text-xs text-danger border border-danger/30 hover:border-danger rounded-pill transition-colors"
                        >
                          Remover
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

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
