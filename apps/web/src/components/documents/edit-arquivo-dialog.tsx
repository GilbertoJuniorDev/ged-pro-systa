'use client';

import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ACESSO, type ArquivoDto } from '@/types';
import { useUpdateArquivo } from '@/hooks/use-arquivos';
import { useDepartmentName } from '@/hooks/use-active-department';
import { useDepartments } from '@/hooks/use-departments';
import { Dialog } from '@/components/ui/dialog';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { NivelAcessoField } from './nivel-acesso-field';
import {
  ArquivoGuardaFields,
  guardaMudou,
  vazioParaNull,
  type GuardaDoArquivo,
} from './arquivo-guarda-fields';

const schema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500).optional().or(z.literal('')),
  departamentoIds: z.array(z.string().uuid()).optional(),
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
});

type FormData = z.infer<typeof schema>;

function guardaDe(arquivo: ArquivoDto): GuardaDoArquivo {
  return {
    enderecamentoId: arquivo.enderecamentoId ?? '',
    suporte: arquivo.suporte,
    responsavelId: arquivo.responsavel?.id ?? '',
    dataAbertura: arquivo.dataAbertura,
  };
}

interface Props {
  arquivo: ArquivoDto;
  onClose: () => void;
}

export function EditArquivoDialog({ arquivo, onClose }: Props) {
  const update = useUpdateArquivo();
  const { data: departamentos } = useDepartments();
  const nomeDepartamento = useDepartmentName();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: arquivo.nome,
      descricao: arquivo.descricao ?? '',
      departamentoIds: [...arquivo.departamentoIds],
      nivelAcesso: arquivo.nivelAcesso,
    },
  });
  const [guardaInicial] = useState(() => guardaDe(arquivo));
  const [guarda, setGuarda] = useState(guardaInicial);

  const departamentoNome = nomeDepartamento(arquivo.departamentoId);
  const extraDepartmentOptions = (departamentos ?? []).filter(
    (d) => d.id !== arquivo.departamentoId,
  );

  function onSubmit(data: FormData) {
    update.mutate(
      {
        id: arquivo.id,
        payload: {
          nome: data.nome,
          descricao: data.descricao ?? null,
          enderecamentoId: vazioParaNull(guarda.enderecamentoId),
          suporte: guarda.suporte,
          // Só envia quando muda: o responsável atual pode ser de um departamento que quem
          // edita não alcança (a API recusaria).
          ...(guarda.responsavelId !== guardaInicial.responsavelId
            ? { responsavelId: vazioParaNull(guarda.responsavelId) }
            : {}),
          ...(guarda.dataAbertura ? { dataAbertura: guarda.dataAbertura } : {}),
          departamentoIds: data.departamentoIds ?? [],
          nivelAcesso: data.nivelAcesso,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title={`Editar Arquivo ${arquivo.codigo}`}
      description={`Departamento (dono): ${departamentoNome}`}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={update.isPending}
      isDirty={isDirty || guardaMudou(guarda, guardaInicial)}
    >
      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="edit-nome">
          Nome <span className="text-danger">*</span>
        </label>
        <input
          id="edit-nome"
          {...register('nome')}
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="mt-1 text-xs text-danger">{errors.nome.message}</p>}
      </div>

      <div>
        <label className="mb-1 block text-sm text-muted-foreground" htmlFor="edit-descricao">
          Descrição
        </label>
        <textarea
          id="edit-descricao"
          {...register('descricao')}
          rows={2}
          className="w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.descricao && (
          <p className="mt-1 text-xs text-danger">{errors.descricao.message}</p>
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

      <ArquivoGuardaFields value={guarda} onChange={setGuarda} responsavelAtual={arquivo.responsavel} />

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
    </Dialog>
  );
}
