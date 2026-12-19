'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { useCreateDossie } from '@/hooks/use-dossies';
import { useArquivos } from '@/hooks/use-arquivos';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { Combobox } from '@/components/ui/combobox';
import { DepartamentoField } from './departamento-field';
import { NivelAcessoField } from './nivel-acesso-field';
import { InteressadoFields, interessadoSchema, somenteDigitos } from './interessado-fields';
import { ClasseField } from './classe-field';
import { useModoUso } from '@/hooks/use-modo-uso';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres').optional().or(z.literal('')),
  arquivoId: z.string().uuid().optional().or(z.literal('')),
  classeId: z.string().uuid().optional().or(z.literal('')),
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
  interessado: interessadoSchema,
});

// No GED a classificação do Dossiê é obrigatória; no RED a Classe é só uma categoria.
const gedSchema = schema.refine((val) => !!val.classeId, {
  path: ['classeId'],
  message: 'No modo GED, o Dossiê precisa de uma Classe',
});

type FormData = z.infer<typeof schema>;

interface Props {
  onClose: () => void;
}

export function CreateDossieDialog({ onClose }: Props) {
  const create = useCreateDossie();
  const { departmentId } = useActiveDepartment();
  const { isGed } = useModoUso();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(isGed ? gedSchema : schema),
    defaultValues: {
      nome: '',
      descricao: '',
      interessado: { interessadoNome: '', interessadoDocumento: '' },
    },
  });
  useUnsavedChanges(isDirty);

  const { data: arquivosAbertos } = useArquivos({
    departamentoId: departmentId,
    status: 'ABERTO',
    limit: 100,
  });
  const arquivoOptions = [
    { value: '', label: 'Nenhum (dossiê avulso)' },
    ...(arquivosAbertos?.data.map((a) => ({ value: a.id, label: `${a.codigo} — ${a.nome}` })) ?? []),
  ];

  function onSubmit(data: FormData) {
    if (!departmentId) return;
    create.mutate(
      {
        nome: data.nome,
        descricao: data.descricao ?? null,
        departamentoId: departmentId,
        arquivoId: data.arquivoId === '' ? null : (data.arquivoId ?? null),
        classeId: data.classeId === '' ? undefined : data.classeId,
        nivelAcesso: data.nivelAcesso,
        interessadoNome: data.interessado.interessadoNome.trim() || undefined,
        interessadoDocumento: somenteDigitos(data.interessado.interessadoDocumento) || undefined,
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
        <h2 className="text-base font-semibold text-foreground mb-5">Novo Dossiê</h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="nome">
              Nome <span className="text-danger">*</span>
            </label>
            <input
              id="nome"
              {...register('nome')}
              placeholder="ex: Processo Trabalhista 1234"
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
              rows={2}
              placeholder="Descreva o assunto deste dossiê..."
              className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
            />
            {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
          </div>
          <DepartamentoField />
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="arquivoId">
              Arquivo
            </label>
            <Controller
              name="arquivoId"
              control={control}
              render={({ field }) => (
                <Combobox
                  value={field.value ?? ''}
                  onValueChange={field.onChange}
                  options={arquivoOptions}
                  placeholder="Nenhum (dossiê avulso)"
                />
              )}
            />
          </div>
          <Controller
            name="classeId"
            control={control}
            render={({ field }) => (
              <ClasseField
                id="classeId"
                departamentoId={departmentId}
                value={field.value}
                onChange={field.onChange}
                error={errors.classeId?.message}
              />
            )}
          />
          <Controller
            name="nivelAcesso"
            control={control}
            render={({ field }) => (
              <NivelAcessoField
                id="nivelAcesso"
                value={field.value}
                onChange={field.onChange}
                placeholder="Restrito, ou o do arquivo se for mais restrito"
              />
            )}
          />
          <Controller
            name="interessado"
            control={control}
            render={({ field }) => (
              <InteressadoFields
                value={field.value}
                onChange={field.onChange}
                errors={{
                  interessadoNome: errors.interessado?.interessadoNome?.message,
                  interessadoDocumento: errors.interessado?.interessadoDocumento?.message,
                }}
              />
            )}
          />
          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={create.isPending}
              className="px-4 py-2 text-sm text-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={create.isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
            >
              {create.isPending ? 'Criando…' : 'Criar Dossiê'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
