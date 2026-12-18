'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { TipoDocumentalDto } from '@/types';
import { useCreateTipoDocumental, useUpdateTipoDocumental } from '@/hooks/use-tipos-documentais';

const schema = z.object({
  nome: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  descricao: z.string().max(255, 'Máximo 255 caracteres'),
});

type FormData = z.infer<typeof schema>;

const INPUT_CLASS =
  'w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';

interface FormDialogProps {
  // Ausente = cadastro de um novo Tipo documental.
  readonly tipo?: TipoDocumentalDto;
  readonly onClose: () => void;
}

export function TipoDocumentalFormDialog({ tipo, onClose }: FormDialogProps) {
  const create = useCreateTipoDocumental();
  const update = useUpdateTipoDocumental();
  const isPending = create.isPending || update.isPending;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nome: tipo?.nome ?? '', descricao: tipo?.descricao ?? '' },
  });

  function onSubmit(data: FormData) {
    const payload = { nome: data.nome, descricao: data.descricao.trim() || null };
    if (tipo) {
      update.mutate({ id: tipo.id, payload }, { onSuccess: onClose });
    } else {
      create.mutate(payload, { onSuccess: onClose });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tipo-documental-dialog-title"
    >
      <div className="bg-surface-elevated border border-border rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
        <h2 id="tipo-documental-dialog-title" className="text-base font-semibold text-foreground mb-5">
          {tipo ? 'Editar Tipo documental' : 'Novo Tipo documental'}
        </h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="tipo-documental-nome">
              Nome <span className="text-danger">*</span>
            </label>
            <input
              id="tipo-documental-nome"
              {...register('nome')}
              placeholder="ex: Ofício"
              className={`${INPUT_CLASS} ${errors.nome ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
          </div>
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="tipo-documental-descricao">
              Descrição
            </label>
            <textarea
              id="tipo-documental-descricao"
              {...register('descricao')}
              rows={2}
              placeholder="Quando usar este tipo..."
              className={`${INPUT_CLASS} resize-none ${errors.descricao ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
            >
              {isPending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
