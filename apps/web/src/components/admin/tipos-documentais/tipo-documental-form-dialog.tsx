'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { TipoDocumentalDto } from '@/types';
import { useCreateTipoDocumental, useUpdateTipoDocumental } from '@/hooks/use-tipos-documentais';
import { Dialog } from '@/components/ui/dialog';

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
    formState: { errors, isDirty },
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
    <Dialog
      title={tipo ? 'Editar Tipo documental' : 'Novo Tipo documental'}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={isPending}
      isDirty={isDirty}
    >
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
    </Dialog>
  );
}
