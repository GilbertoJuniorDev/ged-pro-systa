'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCreateModule } from '@/hooks/use-modules';
import { Dialog } from '@/components/ui/dialog';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  slug: z
    .string()
    .min(2, 'Mínimo 2 caracteres')
    .max(100, 'Máximo 100 caracteres')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Apenas letras minúsculas, números e hífens'),
  descricao: z.string().max(255, 'Máximo 255 caracteres').optional().or(z.literal('')),
  icone: z.string().max(255).optional().or(z.literal('')),
  // Texto no campo, número no envio: digitar e desfazer não conta como alteração.
  ordem: z.string().pipe(
    z.coerce.number().int('Deve ser um número inteiro').min(0, 'Não pode ser negativo'),
  ),
});

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

interface Props {
  onClose: () => void;
}

export function CreateModuloDialog({ onClose }: Props) {
  const create = useCreateModule();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<FormInput, unknown, FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nome: '', slug: '', descricao: '', ordem: '' },
  });

  function onSubmit(data: FormData) {
    create.mutate(
      {
        nome: data.nome,
        slug: data.slug,
        descricao: data.descricao ?? null,
        icone: data.icone ?? null,
        ordem: data.ordem,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Novo Módulo"
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Criar Módulo"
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
          placeholder="ex: Documentos"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="slug">
          Slug <span className="text-danger">*</span>
        </label>
        <input
          id="slug"
          {...register('slug')}
          placeholder="ex: documentos"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring font-mono"
        />
        {errors.slug && <p className="text-danger text-xs mt-1">{errors.slug.message}</p>}
        <p className="text-muted-foreground text-xs mt-1">
          O slug é o identificador usado no código para controlar acesso (ex: <code>documentos</code>).
        </p>
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...register('descricao')}
          rows={2}
          placeholder="Descreva o que este módulo representa..."
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
        {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="ordem">
          Ordem de exibição
        </label>
        <input
          id="ordem"
          type="number"
          min={0}
          {...register('ordem')}
          placeholder="0"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.ordem && <p className="text-danger text-xs mt-1">{errors.ordem.message}</p>}
      </div>
    </Dialog>
  );
}
