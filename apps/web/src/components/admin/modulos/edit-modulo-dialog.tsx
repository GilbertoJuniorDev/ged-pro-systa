'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ModuleDto } from '@/types';
import { useUpdateModule } from '@/hooks/use-modules';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  slug: z
    .string()
    .min(2, 'Mínimo 2 caracteres')
    .max(100, 'Máximo 100 caracteres')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Apenas letras minúsculas, números e hífens'),
  descricao: z.string().max(255).optional().or(z.literal('')),
  icone: z.string().max(255).optional().or(z.literal('')),
  // Texto no campo, número no envio: digitar e desfazer não conta como alteração.
  ordem: z.string().pipe(
    z.coerce.number().int('Deve ser um número inteiro').min(0, 'Não pode ser negativo'),
  ),
  isActive: z.boolean(),
});

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

interface Props {
  modulo: ModuleDto;
  onClose: () => void;
}

export function EditModuloDialog({ modulo, onClose }: Props) {
  const update = useUpdateModule();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormInput, unknown, FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: modulo.nome,
      slug: modulo.slug,
      descricao: modulo.descricao ?? '',
      icone: modulo.icone ?? '',
      ordem: String(modulo.ordem),
      isActive: modulo.isActive,
    },
  });

  function onSubmit(data: FormData) {
    update.mutate(
      {
        id: modulo.id,
        payload: {
          nome: data.nome,
          slug: data.slug,
          descricao: data.descricao ?? null,
          icone: data.icone ?? null,
          ordem: data.ordem,
          isActive: data.isActive,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Editar Módulo"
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
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-slug">
          Slug <span className="text-danger">*</span>
        </label>
        <input
          id="edit-slug"
          {...register('slug')}
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring font-mono"
        />
        {errors.slug && <p className="text-danger text-xs mt-1">{errors.slug.message}</p>}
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
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-ordem">
          Ordem de exibição
        </label>
        <input
          id="edit-ordem"
          type="number"
          min={0}
          {...register('ordem')}
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.ordem && <p className="text-danger text-xs mt-1">{errors.ordem.message}</p>}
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
          Módulo ativo
        </label>
      </div>
    </Dialog>
  );
}
