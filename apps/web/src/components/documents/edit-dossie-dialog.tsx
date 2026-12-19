'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO, type DossieDto } from '@/types';
import { useUpdateDossie } from '@/hooks/use-dossies';
import { useArquivos } from '@/hooks/use-arquivos';
import { useDepartments } from '@/hooks/use-departments';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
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
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: dossie.nome,
      descricao: dossie.descricao ?? '',
      arquivoId: dossie.arquivoId ?? '',
      classeId: dossie.classeId ?? '',
      nivelAcesso: dossie.nivelAcesso,
      interessado: interessadoDoDto(dossie),
    },
  });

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
    <Dialog
      title="Editar Dossiê"
      description={`Departamento: ${departamentoNome}`}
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
    </Dialog>
  );
}
