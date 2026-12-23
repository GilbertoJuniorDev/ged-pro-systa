'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { DESTINACAO_FINAL, EVENTO_INICIO, UNIDADE_PRAZO, type ClasseDto, type TemporalidadeDto } from '@/types';
import { usePublishTemporalidade } from '@/hooks/use-classes';
import { rotuloClasse } from '@/lib/classes';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog } from '@/components/ui/dialog';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_LABEL,
  UNIDADE_OPTIONS,
  vazioParaNull,
} from './plano-classificacao-labels';
import * as s from '@/components/ui/form-styles';

// Texto no campo, número no envio: digitar e desfazer não conta como alteração.
const prazo = z.string().min(1, 'Informe um número').pipe(
  z.coerce
    .number({ invalid_type_error: 'Informe um número' })
    .int('Deve ser um número inteiro')
    .min(0, 'Não pode ser negativo')
    .max(1200, 'Máximo 1200'),
);

const schema = z
  .object({
    prazoCorrente: prazo,
    prazoIntermediario: prazo,
    unidade: z.enum([UNIDADE_PRAZO.MESES, UNIDADE_PRAZO.ANOS]),
    eventoInicio: z.enum([EVENTO_INICIO.ENCERRAMENTO_DOSSIE, EVENTO_INICIO.DATA_DOCUMENTO], {
      required_error: 'Selecione o evento de início',
    }),
    destinacao: z.enum([DESTINACAO_FINAL.GUARDA_PERMANENTE, DESTINACAO_FINAL.ELIMINACAO], {
      required_error: 'Selecione a destinação',
    }),
    vigenteDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data'),
    baseLegal: z.string().max(2000, 'Máximo 2000 caracteres').optional(),
    observacao: z.string().max(2000, 'Máximo 2000 caracteres').optional(),
  })
  .refine((dados) => dados.destinacao !== DESTINACAO_FINAL.ELIMINACAO || !!dados.baseLegal?.trim(), {
    path: ['baseLegal'],
    message: 'A base legal é obrigatória na Eliminação',
  });

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

const EVENTO_OPTIONS = Object.entries(EVENTO_INICIO_LABEL).map(([value, label]) => ({ value, label }));
const DESTINACAO_OPTIONS = Object.entries(DESTINACAO_LABEL).map(([value, label]) => ({ value, label }));

interface Props {
  readonly classe: ClasseDto;
  /** Versão de onde partem os campos; ausente na primeira. */
  readonly vigente?: TemporalidadeDto;
  readonly onClose: () => void;
}

/** Publica uma versão nova. As anteriores são registro e nunca mudam. */
export function PublicarTemporalidadeDialog({ classe, vigente, onClose }: Props) {
  const publish = usePublishTemporalidade();
  const { register, handleSubmit, control, watch, formState: { errors, isDirty } } = useForm<FormInput, unknown, FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      prazoCorrente: vigente ? String(vigente.prazoCorrente) : '',
      prazoIntermediario: vigente ? String(vigente.prazoIntermediario) : '',
      unidade: vigente?.unidade ?? UNIDADE_PRAZO.ANOS,
      eventoInicio: vigente?.eventoInicio,
      destinacao: vigente?.destinacao,
      vigenteDesde: hojeNoFusoDaInstancia(),
      baseLegal: vigente?.baseLegal ?? '',
      observacao: vigente?.observacao ?? '',
    },
  });

  function onSubmit(data: FormData) {
    publish.mutate(
      {
        classeId: classe.id,
        payload: {
          ...data,
          baseLegal: vazioParaNull(data.baseLegal),
          observacao: vazioParaNull(data.observacao),
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Nova versão da Temporalidade"
      description={
        vigente
          ? `${rotuloClasse(classe)}. Os campos trazem a versão ${vigente.versao}, a vigente. As versões anteriores não são alteradas.`
          : `${rotuloClasse(classe)}. Esta será a primeira versão.`
      }
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Publicar versão"
      pendingLabel="Publicando…"
      isPending={publish.isPending}
      isDirty={isDirty}
      submitDisabled={vigente !== undefined && !isDirty} // sem mudança, seria uma versão repetida
    >
      <div className="grid sm:grid-cols-3 gap-4">
        <div>
          <label className={s.LABEL_CLASS} htmlFor="prazoCorrente">Prazo corrente *</label>
          <input id="prazoCorrente" type="number" min={0} {...register('prazoCorrente')} className={s.INPUT_CLASS} />
          {errors.prazoCorrente && <p className={s.ERROR_CLASS}>{errors.prazoCorrente.message}</p>}
        </div>
        <div>
          <label className={s.LABEL_CLASS} htmlFor="prazoIntermediario">Prazo intermediário *</label>
          <input id="prazoIntermediario" type="number" min={0} {...register('prazoIntermediario')} className={s.INPUT_CLASS} />
          {errors.prazoIntermediario && <p className={s.ERROR_CLASS}>{errors.prazoIntermediario.message}</p>}
        </div>
        <div>
          <label className={s.LABEL_CLASS} htmlFor="unidade">Unidade *</label>
          <Controller name="unidade" control={control} render={({ field }) => (
            <Combobox id="unidade" value={field.value} onValueChange={field.onChange} options={UNIDADE_OPTIONS} />
          )} />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={s.LABEL_CLASS} htmlFor="eventoInicio">Evento de início *</label>
          <Controller name="eventoInicio" control={control} render={({ field }) => (
            <Combobox id="eventoInicio" value={field.value} onValueChange={field.onChange} options={EVENTO_OPTIONS} placeholder="Selecione" error={!!errors.eventoInicio} />
          )} />
          {errors.eventoInicio && <p className={s.ERROR_CLASS}>{errors.eventoInicio.message}</p>}
        </div>
        <div>
          <label className={s.LABEL_CLASS} htmlFor="destinacao">Destinação *</label>
          <Controller name="destinacao" control={control} render={({ field }) => (
            <Combobox id="destinacao" value={field.value} onValueChange={field.onChange} options={DESTINACAO_OPTIONS} placeholder="Selecione" error={!!errors.destinacao} />
          )} />
          {errors.destinacao && <p className={s.ERROR_CLASS}>{errors.destinacao.message}</p>}
        </div>
      </div>
      <div>
        <label className={s.LABEL_CLASS} htmlFor="vigenteDesde">Vigente desde *</label>
        <Controller name="vigenteDesde" control={control} render={({ field }) => (
          <DatePicker id="vigenteDesde" value={field.value} onChange={field.onChange} error={!!errors.vigenteDesde} />
        )} />
        {errors.vigenteDesde && <p className={s.ERROR_CLASS}>{errors.vigenteDesde.message}</p>}
      </div>
      <div>
        <label className={s.LABEL_CLASS} htmlFor="baseLegal">
          Base legal{watch('destinacao') === DESTINACAO_FINAL.ELIMINACAO && ' *'}
        </label>
        <textarea id="baseLegal" rows={2} {...register('baseLegal')} className={`${s.INPUT_CLASS} resize-none`} />
        {errors.baseLegal && <p className={s.ERROR_CLASS}>{errors.baseLegal.message}</p>}
      </div>
      <div>
        <label className={s.LABEL_CLASS} htmlFor="observacao">Observação</label>
        <textarea id="observacao" rows={2} {...register('observacao')} className={`${s.INPUT_CLASS} resize-none`} />
        {errors.observacao && <p className={s.ERROR_CLASS}>{errors.observacao.message}</p>}
      </div>
    </Dialog>
  );
}
