'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { DepartmentDto } from '@/types';
import { useUpdateDepartment } from '@/hooks/use-departments';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { siglaSchema } from './departamento-schema';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  sigla: siglaSchema,
  descricao: z.string().max(255).optional().or(z.literal('')),
  isActive: z.boolean(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  departamento: DepartmentDto;
  onClose: () => void;
}

export function EditDepartamentoDialog({ departamento, onClose }: Props) {
  const update = useUpdateDepartment();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: departamento.nome,
      sigla: departamento.sigla,
      descricao: departamento.descricao ?? '',
      isActive: departamento.isActive,
    },
  });

  function onSubmit(data: FormData) {
    update.mutate(
      {
        id: departamento.id,
        payload: {
          nome: data.nome,
          sigla: data.sigla,
          descricao: data.descricao ?? null,
          isActive: data.isActive,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Editar Departamento"
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={update.isPending}
      isDirty={isDirty}
    >
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-nome">
          Nome <span className="text-danger">*</span>
        </label>
        <input
          id="edit-nome"
          {...register('nome')}
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-sigla">
          Sigla <span className="text-danger">*</span>
        </label>
        <input
          id="edit-sigla"
          {...register('sigla')}
          placeholder="ex: RH"
          maxLength={10}
          aria-describedby="edit-sigla-ajuda"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground uppercase placeholder:text-muted-foreground placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <p id="edit-sigla-ajuda" className="text-xs text-muted-foreground mt-1">
          Vale para Arquivos novos; os já criados mantêm o código atual.
        </p>
        {errors.sigla && <p className="text-danger text-xs mt-1">{errors.sigla.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-descricao">
          Descrição
        </label>
        <textarea
          id="edit-descricao"
          {...register('descricao')}
          rows={2}
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
        {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
      </div>
      <div className="flex items-center gap-3">
        <Controller
          name="isActive"
          control={control}
          render={({ field: { value, ...field } }) => (
            <Checkbox id="edit-isActive" checked={value} {...field} />
          )}
        />
        <label className="text-sm text-muted-foreground cursor-pointer" htmlFor="edit-isActive">
          Departamento ativo
        </label>
      </div>
    </Dialog>
  );
}
