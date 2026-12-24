'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCreatePermission } from '@/hooks/use-permission-management';
import { useModules } from '@/hooks/use-modules';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';

const schema = z.object({
  nome: z.string().min(3, 'Mínimo 3 caracteres').max(100, 'Máximo 100 caracteres'),
  descricao: z.string().max(255, 'Máximo 255 caracteres').optional().or(z.literal('')),
  moduloId: z.string().uuid().nullable().optional(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  onClose: () => void;
}

export function CreatePermissaoDialog({ onClose }: Props) {
  const create = useCreatePermission();
  const { data: modulos } = useModules();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nome: '', descricao: '', moduloId: null },
  });

  function onSubmit(data: FormData) {
    create.mutate(
      {
        nome: data.nome,
        descricao: data.descricao ?? undefined,
        moduloId: data.moduloId ?? null,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Nova Permissão"
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Criar"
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
          placeholder="ex: documentos.criar"
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...register('descricao')}
          rows={3}
          placeholder="Descreva o que esta permissão permite..."
          className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
        {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="moduloId">
          Módulo
        </label>
        <Controller
          name="moduloId"
          control={control}
          render={({ field }) => (
            <Combobox
              value={field.value ?? ''}
              onValueChange={(v) => field.onChange(v === '' ? null : v)}
              placeholder="— Sem módulo —"
              searchPlaceholder="Buscar módulo…"
              error={!!errors.moduloId}
              options={[
                { value: '', label: '— Sem módulo —' },
                ...(modulos ?? []).map((m) => ({
                  value: m.id,
                  label: `${m.nome} (${m.slug})`,
                })),
              ]}
            />
          )}
        />
        {errors.moduloId && <p className="text-danger text-xs mt-1">{errors.moduloId.message}</p>}
      </div>
    </Dialog>
  );
}
