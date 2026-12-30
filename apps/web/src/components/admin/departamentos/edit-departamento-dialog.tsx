'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DepartmentListItemDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useUpdateDepartment } from '@/hooks/use-departments';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { DepartamentoFields } from './departamento-fields';
import { departamentoSchema, type DepartamentoFormData } from './departamento-schema';

interface Props {
  departamento: DepartmentListItemDto;
  onClose: () => void;
}

export function EditDepartamentoDialog({ departamento, onClose }: Props) {
  const update = useUpdateDepartment();
  const { departmentId: activeId, departments } = useActiveDepartment();
  const [isActive, setIsActive] = useState(departamento.isActive);
  /** O que falta gravar, à espera da confirmação de inativar. */
  const [awaitingConfirm, setAwaitingConfirm] = useState<DepartamentoFormData | null>(null);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<DepartamentoFormData>({
    resolver: zodResolver(departamentoSchema),
    defaultValues: {
      nome: departamento.nome,
      sigla: departamento.sigla,
      descricao: departamento.descricao ?? '',
      icone: departamento.icone,
      cor: departamento.cor,
      responsavelId: departamento.responsavel?.id ?? null,
    },
  });

  const save = (data: DepartamentoFormData) =>
    update.mutate({ id: departamento.id, payload: { ...data, isActive } }, { onSuccess: onClose });

  return (
    <>
      <Dialog
        title="Editar Departamento"
        onClose={onClose}
        onSubmit={handleSubmit((data) => {
          if (departamento.isActive && !isActive) setAwaitingConfirm(data);
          else save(data);
        })}
        submitLabel="Salvar"
        pendingLabel="Salvando…"
        isPending={update.isPending}
        isDirty={isDirty || isActive !== departamento.isActive}
      >
        <DepartamentoFields
          register={register}
          control={control}
          errors={errors}
          siglaHelp={
            departamento.siglaBloqueada
              ? 'Não muda: o departamento já tem Arquivos, e o código deles usa esta sigla.'
              : 'Muda até o primeiro Arquivo do departamento.'
          }
          siglaBloqueada={departamento.siglaBloqueada}
          responsavel={departamento.responsavel}
        />
        <div className="flex items-center gap-3">
          <Checkbox
            id="departamento-ativo"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          <label className="cursor-pointer text-sm text-muted-foreground" htmlFor="departamento-ativo">
            Departamento ativo
          </label>
        </div>
      </Dialog>

      {awaitingConfirm && (
        <ConfirmDialog
          title="Inativar departamento?"
          description={
            <InativarDescricao
              departamento={departamento}
              isActiveDepartment={departamento.id === activeId}
              hasOther={departments.some(({ id }) => id !== departamento.id)}
            />
          }
          confirmLabel="Inativar"
          pendingLabel="Inativando…"
          tone="danger"
          isPending={update.isPending}
          onConfirm={() => save(awaitingConfirm)}
          onCancel={() => setAwaitingConfirm(null)}
        />
      )}
    </>
  );
}

interface InativarDescricaoProps {
  readonly departamento: DepartmentListItemDto;
  /** É nele que quem está inativando trabalha agora. */
  readonly isActiveDepartment: boolean;
  /** Há outro para onde ir. */
  readonly hasOther: boolean;
}

export function InativarDescricao({ departamento, isActiveDepartment, hasOther }: InativarDescricaoProps) {
  const { nome, documentosCount } = departamento;
  const documentos =
    documentosCount === 0
      ? 'nenhum documento que você possa ver'
      : `${documentosCount.toLocaleString('pt-BR')} ${documentosCount === 1 ? 'documento' : 'documentos'} que você pode ver`;

  return (
    <>
      <p>
        <span className="font-medium text-foreground">“{nome}”</span> tem {documentos}, sem contar a Lixeira. Os
        Arquivos, Dossiês e documentos dele saem de todas as listas de trabalho, inclusive para
        administradores, até ele ser reativado. Um link direto continua abrindo cada item.
      </p>
      {isActiveDepartment && (
        <p className="mt-2">
          {hasOther
            ? 'Ele é o seu Departamento ativo: ao inativá-lo, você passa a trabalhar em outro.'
            : 'Ele é o seu Departamento ativo e não há outro disponível: as telas de trabalho só voltam a abrir quando um departamento for cadastrado ou reativado em Configurações.'}
        </p>
      )}
    </>
  );
}
