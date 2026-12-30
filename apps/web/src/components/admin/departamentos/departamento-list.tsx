'use client';

import { useState } from 'react';
import { Building2, Pencil, Trash2 } from 'lucide-react';
import type { DepartmentListItemDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import {
  departamentoEmUso,
  useDeleteDepartment,
  useDepartments,
  useUpdateDepartment,
} from '@/hooks/use-departments';
import { DepartmentIcon } from '@/components/departments/department-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { AtivoBadge } from '../ativo-badge';
import { EditDepartamentoDialog, InativarDescricao } from './edit-departamento-dialog';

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
  const [editTarget, setEditTarget] = useState<DepartmentListItemDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DepartmentListItemDto | null>(null);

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
          {
            header: 'Nome',
            cell: (d) => (
              <span className="flex items-center gap-3">
                <DepartmentIcon department={d} size="sm" />
                <span className="min-w-0 break-words">{d.nome}</span>
              </span>
            ),
          },
          { header: 'Sigla', cell: (d) => d.sigla, className: 'font-mono' },
          {
            header: 'Responsável',
            cell: ({ responsavel }) =>
              responsavel ? `${responsavel.nome}${responsavel.ativo ? '' : ' (inativo)'}` : '—',
          },
          {
            header: 'Usuários',
            cell: (d) => d.usuariosCount.toLocaleString('pt-BR'),
            align: 'right',
            className: 'tabular-nums',
          },
          {
            header: 'Documentos',
            cell: (d) => d.documentosCount.toLocaleString('pt-BR'),
            align: 'right',
            className: 'tabular-nums',
          },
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
        <RemoverDepartamento departamento={deleteTarget} onClose={() => setDeleteTarget(null)} />
      )}
    </>
  );
}

interface RemoverProps {
  readonly departamento: DepartmentListItemDto;
  readonly onClose: () => void;
}

/** Pergunta se remove. Se o departamento está em uso, diz o que há nele e oferece inativar. */
function RemoverDepartamento({ departamento, onClose }: RemoverProps) {
  const remove = useDeleteDepartment();
  const update = useUpdateDepartment();
  const { departmentId: activeId, departments } = useActiveDepartment();
  const nome = <span className="font-medium text-foreground">&quot;{departamento.nome}&quot;</span>;

  if (!departamentoEmUso(remove.error)) {
    return (
      <ConfirmDialog
        title="Remover departamento?"
        description={<>O departamento {nome} será removido.</>}
        confirmLabel="Remover"
        pendingLabel="Removendo…"
        tone="danger"
        isPending={remove.isPending}
        onConfirm={() => remove.mutate(departamento.id, { onSuccess: onClose })}
        onCancel={onClose}
      />
    );
  }

  const recusa = <p className="mb-2">{remove.error.message}</p>;
  return departamento.isActive ? (
    <ConfirmDialog
      title="Inativar em vez de remover?"
      description={
        <>
          {recusa}
          <InativarDescricao
            departamento={departamento}
            isActiveDepartment={departamento.id === activeId}
            hasOther={departments.some(({ id }) => id !== departamento.id)}
          />
        </>
      }
      confirmLabel="Inativar"
      pendingLabel="Inativando…"
      tone="danger"
      isPending={update.isPending}
      onConfirm={() => update.mutate({ id: departamento.id, payload: { isActive: false } }, { onSuccess: onClose })}
      onCancel={onClose}
    />
  ) : (
    <ConfirmDialog
      title="Não é possível remover"
      description={<>{recusa}<p>Ele já está inativo.</p></>}
      confirmLabel="Entendi"
      pendingLabel="Entendi"
      isPending={false}
      onConfirm={onClose}
      onCancel={onClose}
    />
  );
}
