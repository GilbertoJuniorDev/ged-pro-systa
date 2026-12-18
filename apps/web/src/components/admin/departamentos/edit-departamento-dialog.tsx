'use client';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { DepartmentDto } from '@/types';
import { useUpdateDepartment } from '@/hooks/use-departments';
import { Checkbox } from '@/components/ui/checkbox';
import { siglaSchema } from './departamento-schema';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  sigla: siglaSchema,
  descricao: z.string().max(255).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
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
    reset,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  useEffect(() => {
    reset({
      nome: departamento.nome,
      sigla: departamento.sigla,
      descricao: departamento.descricao ?? '',
      isActive: departamento.isActive,
    });
  }, [departamento, reset]);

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-surface-elevated border border-border rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
        <h2 className="text-base font-semibold text-foreground mb-5">Editar Departamento</h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
            <Checkbox
              id="edit-isActive"
              {...register('isActive')}
            />
            <label className="text-sm text-muted-foreground cursor-pointer" htmlFor="edit-isActive">
              Departamento ativo
            </label>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={update.isPending}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={update.isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
            >
              {update.isPending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
