'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { DESTINACAO_FINAL, EVENTO_INICIO, UNIDADE_PRAZO, type ClasseDto } from '@/types';
import { usePublishTemporalidade } from '@/hooks/use-classes';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_LABEL,
  UNIDADE_OPTIONS,
  vazioParaNull,
} from './plano-classificacao-labels';
import * as s from './form-styles';

const prazo = z.coerce
  .number({ invalid_type_error: 'Informe um número' })
  .int('Deve ser um número inteiro')
  .min(0, 'Não pode ser negativo');

const schema = z.object({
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
});

type FormData = z.infer<typeof schema>;

const EVENTO_OPTIONS = Object.entries(EVENTO_INICIO_LABEL).map(([value, label]) => ({ value, label }));
const DESTINACAO_OPTIONS = Object.entries(DESTINACAO_LABEL).map(([value, label]) => ({ value, label }));

interface Props {
  readonly classe: ClasseDto;
  readonly onClose: () => void;
}

export function PublicarTemporalidadeDialog({ classe, onClose }: Props) {
  const publish = usePublishTemporalidade();
  const { register, handleSubmit, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { unidade: UNIDADE_PRAZO.ANOS, vigenteDesde: hojeNoFusoDaInstancia() },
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
    <div className={s.DIALOG_OVERLAY_CLASS} role="dialog" aria-modal="true" aria-labelledby="publicar-temporalidade-titulo">
      <div className={s.DIALOG_PANEL_CLASS}>
        <h2 id="publicar-temporalidade-titulo" className="text-base font-semibold text-foreground">
          Nova versão da Temporalidade
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">
          {classe.codigo} — {classe.nome}. As versões anteriores não são alteradas.
        </p>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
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
          <div className="grid grid-cols-2 gap-4">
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
            <label className={s.LABEL_CLASS} htmlFor="baseLegal">Base legal</label>
            <textarea id="baseLegal" rows={2} {...register('baseLegal')} className={`${s.INPUT_CLASS} resize-none`} />
          </div>
          <div>
            <label className={s.LABEL_CLASS} htmlFor="observacao">Observação</label>
            <textarea id="observacao" rows={2} {...register('observacao')} className={`${s.INPUT_CLASS} resize-none`} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} disabled={publish.isPending} className={s.BUTTON_SECONDARY_CLASS}>
              Cancelar
            </button>
            <button type="submit" disabled={publish.isPending} className={s.BUTTON_PRIMARY_CLASS}>
              {publish.isPending ? 'Publicando…' : 'Publicar versão'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
