'use client';

import { useState } from 'react';
import { Building2, Pencil, Trash2 } from 'lucide-react';
import type { DepartmentDto } from '@/types';
import { useDepartments, useDeleteDepartment } from '@/hooks/use-departments';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { AtivoBadge } from '../ativo-badge';
import { EditDepartamentoDialog } from './edit-departamento-dialog';

interface StatTileProps {
  label: string;
  value: number;
  accent: string;
}

function StatTile({ label, value, accent }: StatTileProps) {
  return (
    <div className="rounded-xl border border-border bg-foreground/5 px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${accent}`}>{value}</p>
    </div>
  );
}

export function DepartamentoList() {
  const { data: departamentos, isError } = useDepartments();
  const deleteDepartamento = useDeleteDepartment();
  const [editTarget, setEditTarget] = useState<DepartmentDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DepartmentDto | null>(null);

  const total = departamentos?.length ?? 0;
  const ativos = departamentos?.filter((d) => d.isActive).length ?? 0;
  const inativos = total - ativos;

  return (
    <>
      {!isError && total > 0 && (
        <div className="mb-6 grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-xl">
          <StatTile label="Total" value={total} accent="text-foreground" />
          <StatTile label="Ativos" value={ativos} accent="text-success" />
          <StatTile label="Inativos" value={inativos} accent="text-muted-foreground" />
        </div>
      )}

      <ListTable
        label="Departamentos"
        columns={[
          { header: 'Nome', cell: (d) => d.nome },
          { header: 'Sigla', cell: (d) => d.sigla, className: 'font-mono' },
          { header: 'Descrição', cell: (d) => d.descricao ?? '—' },
          { header: 'Status', cell: (d) => <AtivoBadge isActive={d.isActive} /> },
        ]}
        rows={departamentos}
        rowKey={(d) => d.id}
        rowLabel={(d) => d.nome}
        error={isError && 'Erro ao carregar departamentos.'}
        empty={{
          icon: <Building2 className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum departamento cadastrado.',
          suggestions: ['Crie o primeiro departamento para organizar os usuários por setor.'],
        }}
        actions={(d) => [
          { label: 'Editar', icon: Pencil, onSelect: () => setEditTarget(d) },
          { label: 'Remover', icon: Trash2, tone: 'danger', onSelect: () => setDeleteTarget(d) },
        ]}
      />

      {editTarget && (
        <EditDepartamentoDialog departamento={editTarget} onClose={() => setEditTarget(null)} />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Remover departamento?"
          description={
            <>
              O departamento <span className="font-medium text-foreground">&quot;{deleteTarget.nome}&quot;</span> será removido.
              Usuários vinculados perderão o vínculo com este departamento.
            </>
          }
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={deleteDepartamento.isPending}
          onConfirm={() => deleteDepartamento.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) })}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}
