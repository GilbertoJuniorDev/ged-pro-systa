'use client';

import { useEffect, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO, SUPORTE_ARQUIVO } from '@/types';
import { useCreateArquivo } from '@/hooks/use-arquivos';
import { useDepartments } from '@/hooks/use-departments';
import { useAuth } from '@/hooks/use-auth';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { NivelAcessoField } from './nivel-acesso-field';
import {
  ArquivoGuardaFields,
  guardaMudou,
  hojeLocal,
  vazioParaNull,
  type GuardaDoArquivo,
} from './arquivo-guarda-fields';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres').optional().or(z.literal('')),
  departamentoId: z.string().uuid('Selecione um departamento'),
  departamentoIds: z.array(z.string().uuid()).optional(),
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  onClose: () => void;
}

export function CreateArquivoDialog({ onClose }: Props) {
  const create = useCreateArquivo();
  const { user } = useAuth();
  const isAdmin = isFullAccessRole(user?.role);
  const { data: departamentos } = useDepartments(isAdmin);
  const {
    register,
    handleSubmit,
    control,
    resetField,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: '',
      descricao: '',
      departamentoId: user?.selectedDepartmentId ?? '',
      departamentoIds: [],
      nivelAcesso: undefined,
    },
  });
  // Por padrão quem cadastra responde pelo Arquivo, aberto hoje.
  const [guardaInicial] = useState<GuardaDoArquivo>(() => ({
    enderecamentoId: '',
    suporte: SUPORTE_ARQUIVO.FISICO,
    responsavelId: user?.id ?? '',
    dataAbertura: hojeLocal(),
  }));
  const [guarda, setGuarda] = useState(guardaInicial);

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

  const departamentoIdOwner = watch('departamentoId');
  const extraDepartmentOptions = (departamentos ?? user?.departamentos ?? []).filter(
    (d) => d.id !== departamentoIdOwner,
  );

  function onSubmit(data: FormData) {
    create.mutate(
      {
        nome: data.nome,
        descricao: data.descricao ?? null,
        enderecamentoId: vazioParaNull(guarda.enderecamentoId),
        suporte: guarda.suporte,
        responsavelId: vazioParaNull(guarda.responsavelId),
        ...(guarda.dataAbertura ? { dataAbertura: guarda.dataAbertura } : {}),
        departamentoId: data.departamentoId,
        departamentoIds: data.departamentoIds ?? [],
        nivelAcesso: data.nivelAcesso,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Novo Arquivo"
      description="O código (ex.: 2026-001) é gerado automaticamente a partir do departamento e do ano."
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Criar Arquivo"
      pendingLabel="Criando…"
      isPending={create.isPending}
      isDirty={isDirty || guardaMudou(guarda, guardaInicial)}
    >
      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="nome">
          Nome <span className="text-danger">*</span>
        </label>
        <input
          id="nome"
          {...register('nome')}
          placeholder="ex: Contratos Administrativos"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="mt-1 text-xs text-danger">{errors.nome.message}</p>}
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...register('descricao')}
          rows={2}
          placeholder="Descreva o conteúdo deste arquivo…"
          className="w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.descricao && (
          <p className="mt-1 text-xs text-danger">{errors.descricao.message}</p>
        )}
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="departamentoId">
          Departamento (dono) <span className="text-danger">*</span>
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
          <p className="mt-1 text-xs text-danger">{errors.departamentoId.message}</p>
        )}
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground">
          Setores adicionais com acesso
        </label>
        <Controller
          name="departamentoIds"
          control={control}
          render={({ field }) => (
            <MultiCombobox
              values={field.value ?? []}
              onValuesChange={field.onChange}
              options={extraDepartmentOptions.map((d) => ({ value: d.id, label: d.nome }))}
              placeholder="Nenhum setor adicional"
            />
          )}
        />
      </div>

      <ArquivoGuardaFields value={guarda} onChange={setGuarda} />

      <Controller
        name="nivelAcesso"
        control={control}
        render={({ field }) => (
          <NivelAcessoField
            id="nivelAcesso"
            value={field.value}
            onChange={field.onChange}
            placeholder="Restrito (padrão)"
          />
        )}
      />
    </Dialog>
  );
}
