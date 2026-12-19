'use client';

import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { useCreateDossie } from '@/hooks/use-dossies';
import { useArquivos } from '@/hooks/use-arquivos';
import { useDepartments } from '@/hooks/use-departments';
import { useAuth } from '@/hooks/use-auth';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import { NivelAcessoField } from './nivel-acesso-field';
import { InteressadoFields, interessadoSchema, somenteDigitos } from './interessado-fields';
import { ClasseField } from './classe-field';
import { useModoUso } from '@/hooks/use-modo-uso';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres').optional().or(z.literal('')),
  departamentoId: z.string().uuid('Selecione um departamento'),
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
  const { user } = useAuth();
  const isAdmin = isFullAccessRole(user?.role);
  const { data: departamentos } = useDepartments(isAdmin);
  const { isGed } = useModoUso();
  const {
    register,
    handleSubmit,
    control,
    resetField,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(isGed ? gedSchema : schema),
    defaultValues: {
      nome: '',
      descricao: '',
      departamentoId: user?.selectedDepartmentId ?? '',
      arquivoId: '',
      classeId: '',
      nivelAcesso: undefined,
      interessado: { interessadoNome: '', interessadoDocumento: '' },
    },
  });

  useEffect(() => {
    if (user?.selectedDepartmentId) {
      resetField('departamentoId', { defaultValue: user.selectedDepartmentId });
    }
  }, [user?.selectedDepartmentId, resetField]);

  const departmentOptions = isAdmin
    ? (departamentos ?? []).map((d) => ({ value: d.id, label: d.nome }))
    : (user?.departamentos ?? [])
        .filter((d) => d.id === user?.selectedDepartmentId)
        .map((d) => ({ value: d.id, label: d.nome }));

  const departamentoIdSelecionado = watch('departamentoId');
  const { data: arquivosAbertos } = useArquivos({
    departamentoId: departamentoIdSelecionado || undefined,
    status: 'ABERTO',
    limit: 100,
  });
  const arquivoOptions = [
    { value: '', label: 'Nenhum (dossiê avulso)' },
    ...(arquivosAbertos?.data.map((a) => ({ value: a.id, label: `${a.codigo} — ${a.nome}` })) ?? []),
  ];

  function onSubmit(data: FormData) {
    create.mutate(
      {
        nome: data.nome,
        descricao: data.descricao ?? null,
        departamentoId: data.departamentoId,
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
    <Dialog
      title="Novo Dossiê"
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Criar Dossiê"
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
      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="departamentoId">
          Departamento <span className="text-danger">*</span>
        </label>
        <Controller
          name="departamentoId"
          control={control}
          render={({ field }) => (
            <Combobox
              value={field.value}
              onValueChange={field.onChange}
              options={departmentOptions}
              placeholder="Selecionar departamento…"
              disabled={!isAdmin}
              error={!!errors.departamentoId}
            />
          )}
        />
        {errors.departamentoId && (
          <p className="text-danger text-xs mt-1">{errors.departamentoId.message}</p>
        )}
      </div>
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
              disabled={!departamentoIdSelecionado}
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
            departamentoId={departamentoIdSelecionado || undefined}
            value={field.value}
            onChange={field.onChange}
            disabled={!departamentoIdSelecionado}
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
    </Dialog>
  );
}
