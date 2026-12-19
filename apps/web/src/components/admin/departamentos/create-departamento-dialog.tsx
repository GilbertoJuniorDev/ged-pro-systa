'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCreateDepartment } from '@/hooks/use-departments';
import { Dialog } from '@/components/ui/dialog';
import { siglaSchema } from './departamento-schema';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  sigla: siglaSchema,
  descricao: z.string().max(255, 'Máximo 255 caracteres').optional().or(z.literal('')),
});

type FormData = z.infer<typeof schema>;

interface Props {
  onClose: () => void;
}

export function CreateDepartamentoDialog({ onClose }: Props) {
  const create = useCreateDepartment();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nome: '', sigla: '', descricao: '' },
  });

  function onSubmit(data: FormData) {
    create.mutate(
      {
        nome: data.nome,
        sigla: data.sigla,
        descricao: data.descricao ?? null,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Novo Departamento"
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Criar Departamento"
      pendingLabel="Criando…"
      isPending={create.isPending}
      isDirty={isDirty}
    >
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="nome">
          Nome <span className="text-danger">*</span>
        </label>
        <input
          id="nome"
          {...register('nome')}
          placeholder="ex: Recursos Humanos"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="sigla">
          Sigla <span className="text-danger">*</span>
        </label>
        <input
          id="sigla"
          {...register('sigla')}
          placeholder="ex: RH"
          maxLength={10}
          aria-describedby="sigla-ajuda"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground uppercase placeholder:text-muted-foreground placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <p id="sigla-ajuda" className="text-xs text-muted-foreground mt-1">
          Aparece no código dos Arquivos do departamento, ex.: RH-2026-001.
        </p>
        {errors.sigla && <p className="text-danger text-xs mt-1">{errors.sigla.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...register('descricao')}
          rows={2}
          placeholder="Descreva o que este departamento representa..."
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
        {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
      </div>
    </Dialog>
  );
}
