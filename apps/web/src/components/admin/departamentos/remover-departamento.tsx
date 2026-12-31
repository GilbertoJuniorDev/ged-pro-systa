'use client';

import type { DepartmentListItemDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { departamentoEmUso, useDeleteDepartment, useUpdateDepartment } from '@/hooks/use-departments';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { InativarDescricao } from './edit-departamento-dialog';

interface Props {
  readonly departamento: DepartmentListItemDto;
  readonly onClose: () => void;
}

/** Pergunta se remove. Se o departamento está em uso, diz o que há nele e oferece inativar. */
export function RemoverDepartamento({ departamento, onClose }: Props) {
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
