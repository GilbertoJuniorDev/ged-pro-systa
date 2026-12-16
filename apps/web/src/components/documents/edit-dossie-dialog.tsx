'use client';

import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO, type DossieDto } from '@/types';
import { useUpdateDossie } from '@/hooks/use-dossies';
import { useArquivos } from '@/hooks/use-arquivos';
import { useDepartments } from '@/hooks/use-departments';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { NivelAcessoField } from './nivel-acesso-field';
import {
  InteressadoFields,
  interessadoDoDto,
  interessadoSchema,
  somenteDigitos,
} from './interessado-fields';
import { ClasseField } from './classe-field';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
  arquivoId: z.string().uuid().optional().or(z.literal('')),
  classeId: z.string().uuid().optional().or(z.literal('')),
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
  interessado: interessadoSchema,
});

type FormData = z.infer<typeof schema>;

interface Props {
  dossie: DossieDto;
  onClose: () => void;
}

export function EditDossieDialog({ dossie, onClose }: Props) {
  const update = useUpdateDossie();
  const { data: departamentos } = useDepartments();
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { interessado: interessadoDoDto(dossie) },
  });

  useEffect(() => {
    reset({
      nome: dossie.nome,
      descricao: dossie.descricao ?? '',
      isActive: dossie.isActive,
      arquivoId: dossie.arquivoId ?? '',
      classeId: dossie.classeId ?? '',
      nivelAcesso: dossie.nivelAcesso,
      interessado: interessadoDoDto(dossie),
    });
  }, [dossie, reset]);

  const departamentoNome = departamentos?.find((d) => d.id === dossie.departamentoId)?.nome ?? '—';
  const { data: arquivosAbertos } = useArquivos({
    departamentoId: dossie.departamentoId,
    status: 'ABERTO',
    limit: 100,
  });
  const arquivoOptions = [
    { value: '', label: 'Nenhum (dossiê avulso)' },
    ...(arquivosAbertos?.data.map((a) => ({ value: a.id, label: `${a.codigo} — ${a.nome}` })) ?? []),
  ];

  function onSubmit(data: FormData) {
    update.mutate(
      {
        id: dossie.id,
        payload: {
          nome: data.nome,
          descricao: data.descricao ?? null,
          isActive: data.isActive,
          arquivoId: data.arquivoId === '' ? null : (data.arquivoId ?? null),
          // Só reenvia a Classe quando muda: reclassificar refixa a Temporalidade.
          classeId: data.classeId && data.classeId !== dossie.classeId ? data.classeId : undefined,
          nivelAcesso: data.nivelAcesso,
          // Vazio limpa o Interessado.
          interessadoNome: data.interessado.interessadoNome.trim() || null,
          interessadoDocumento: somenteDigitos(data.interessado.interessadoDocumento) || null,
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
        <h2 className="text-base font-semibold text-foreground mb-1">Editar Dossiê</h2>
        <p className="text-xs text-muted-foreground mb-5">
          Departamento: <span className="text-muted-foreground">{departamentoNome}</span>
        </p>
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
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="edit-arquivoId">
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
                id="edit-classeId"
                departamentoId={dossie.departamentoId}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            name="nivelAcesso"
            control={control}
            render={({ field }) => (
              <NivelAcessoField
                id="edit-nivelAcesso"
                value={field.value}
                onChange={field.onChange}
                placeholder="Selecionar…"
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
          <div className="flex items-center gap-3">
            <Checkbox
              id="edit-isActive"
              {...register('isActive')}
            />
            <label className="text-sm text-muted-foreground cursor-pointer" htmlFor="edit-isActive">
              Dossiê ativo
            </label>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={update.isPending}
              className="px-4 py-2 text-sm text-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={update.isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-lg transition-colors disabled:opacity-50"
            >
              {update.isPending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
