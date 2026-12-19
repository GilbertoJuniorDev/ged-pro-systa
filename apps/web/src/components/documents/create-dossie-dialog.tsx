'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { useCreateDossie } from '@/hooks/use-dossies';
import { useArquivos } from '@/hooks/use-arquivos';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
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
      arquivoId: '',
      classeId: '',
      nivelAcesso: undefined,
      interessado: { interessadoNome: '', interessadoDocumento: '' },
    },
  });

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
    </Dialog>
  );
}
