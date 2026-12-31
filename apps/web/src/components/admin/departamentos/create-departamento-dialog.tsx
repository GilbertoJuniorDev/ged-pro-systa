'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateDepartment } from '@/hooks/use-departments';
import { Dialog } from '@/components/ui/dialog';
import { DepartamentoFields } from './departamento-fields';
import { departamentoSchema, type DepartamentoFormData } from './departamento-schema';

interface Props {
  onClose: () => void;
}

export function CreateDepartamentoDialog({ onClose }: Props) {
  const create = useCreateDepartment();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<DepartamentoFormData>({
    resolver: zodResolver(departamentoSchema),
    defaultValues: { nome: '', sigla: '', descricao: '', icone: null, cor: null, responsavelId: null },
  });

  return (
    <Dialog
      title="Novo Departamento"
      onClose={onClose}
      onSubmit={handleSubmit((data) => create.mutate(data, { onSuccess: onClose }))}
      submitLabel="Criar Departamento"
      pendingLabel="Criando…"
      isPending={create.isPending}
      isDirty={isDirty}
    >
      <DepartamentoFields
        register={register}
        control={control}
        errors={errors}
        siglaHelp="Aparece no código dos Arquivos do departamento, ex.: RH-2026-001."
      />
    </Dialog>
  );
}
