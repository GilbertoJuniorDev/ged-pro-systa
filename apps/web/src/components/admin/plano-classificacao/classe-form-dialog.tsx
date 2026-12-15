'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ClasseDto } from '@/types';
import { useCreateClasse, useUpdateClasse } from '@/hooks/use-classes';
import { useDepartments } from '@/hooks/use-departments';
import { Combobox } from '@/components/ui/combobox';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { vazioParaNull } from './plano-classificacao-labels';
import * as s from './form-styles';

const schema = z.object({
  codigo: z.string().min(1, 'Código é obrigatório').max(30, 'Máximo 30 caracteres'),
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres').optional(),
  classeMaeId: z.string(),
  departamentoIds: z.array(z.string()),
});

type FormData = z.infer<typeof schema>;

interface Props {
  readonly classes: readonly ClasseDto[];
  // Ausente = criação.
  readonly classe?: ClasseDto;
  readonly onClose: () => void;
}

export function ClasseFormDialog({ classes, classe, onClose }: Props) {
  const create = useCreateClasse();
  const update = useUpdateClasse();
  const { data: departamentos } = useDepartments();
  const pending = create.isPending || update.isPending;
  const { register, handleSubmit, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      codigo: classe?.codigo ?? '',
      nome: classe?.nome ?? '',
      descricao: classe?.descricao ?? '',
      classeMaeId: classe?.classeMaeId ?? '',
      departamentoIds: [...(classe?.departamentoIds ?? [])],
    },
  });

  const maeOptions = [
    { value: '', label: 'Nenhuma (Classe raiz)' },
    ...classes
      .filter((c) => c.id !== classe?.id)
      .map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nome}` })),
  ];
  const departamentoOptions = (departamentos ?? []).map((d) => ({ value: d.id, label: d.nome }));

  function onSubmit(data: FormData) {
    const payload = {
      codigo: data.codigo,
      nome: data.nome,
      descricao: vazioParaNull(data.descricao),
      departamentoIds: data.departamentoIds,
    };
    if (classe) {
      update.mutate(
        { id: classe.id, payload: { ...payload, classeMaeId: vazioParaNull(data.classeMaeId) } },
        { onSuccess: onClose },
      );
    } else {
      create.mutate(
        { ...payload, ...(data.classeMaeId ? { classeMaeId: data.classeMaeId } : {}) },
        { onSuccess: onClose },
      );
    }
  }

  return (
    <div className={s.DIALOG_OVERLAY_CLASS} role="dialog" aria-modal="true" aria-labelledby="classe-form-titulo">
      <div className={s.DIALOG_PANEL_CLASS}>
        <h2 id="classe-form-titulo" className="mb-5 text-base font-semibold text-foreground">
          {classe ? 'Editar Classe' : 'Nova Classe'}
        </h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={s.LABEL_CLASS} htmlFor="codigo">Código *</label>
              <input id="codigo" {...register('codigo')} placeholder="ex: 010.1" className={s.INPUT_CLASS} />
              {errors.codigo && <p className={s.ERROR_CLASS}>{errors.codigo.message}</p>}
            </div>
            <div className="col-span-2">
              <label className={s.LABEL_CLASS} htmlFor="nome">Nome *</label>
              <input id="nome" {...register('nome')} className={s.INPUT_CLASS} />
              {errors.nome && <p className={s.ERROR_CLASS}>{errors.nome.message}</p>}
            </div>
          </div>
          <div>
            <label className={s.LABEL_CLASS} htmlFor="descricao">Descrição</label>
            <textarea id="descricao" rows={2} {...register('descricao')} className={`${s.INPUT_CLASS} resize-none`} />
            {errors.descricao && <p className={s.ERROR_CLASS}>{errors.descricao.message}</p>}
          </div>
          <div>
            <label className={s.LABEL_CLASS} htmlFor="classeMaeId">Classe mãe</label>
            <Controller name="classeMaeId" control={control} render={({ field }) => (
              <Combobox id="classeMaeId" value={field.value} onValueChange={field.onChange} options={maeOptions} placeholder="Nenhuma (Classe raiz)" />
            )} />
          </div>
          <div>
            <span className={s.LABEL_CLASS}>Restrita aos departamentos</span>
            <Controller name="departamentoIds" control={control} render={({ field }) => (
              <MultiCombobox values={field.value} onValuesChange={field.onChange} options={departamentoOptions} placeholder="Todos os departamentos" />
            )} />
            <p className="mt-1 text-xs text-muted-foreground">Sem seleção, a Classe vale para todos.</p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} disabled={pending} className={s.BUTTON_SECONDARY_CLASS}>
              Cancelar
            </button>
            <button type="submit" disabled={pending} className={s.BUTTON_PRIMARY_CLASS}>
              {pending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
