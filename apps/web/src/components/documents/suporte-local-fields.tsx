'use client';

import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { SUPORTE_ARQUIVO } from '@/types';
import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { caminhoDoLocal, opcoesDeLocal, SUPORTE_ARQUIVO_LABEL } from '@/lib/enderecamento';
import { Combobox } from '@/components/ui/combobox';
import { localParaGravar, type ArquivoFormData, type LocalSalvo } from './arquivo-form';

const LABEL_CLASS = 'mb-1 block text-sm text-muted-foreground';

const SUPORTE_OPTIONS = Object.values(SUPORTE_ARQUIVO).map((value) => ({
  value,
  label: SUPORTE_ARQUIVO_LABEL[value],
}));

interface Props {
  readonly form: UseFormReturn<ArquivoFormData>;
  readonly salvo?: LocalSalvo;
}

/** Suporte do Arquivo e, se houver algo físico, o local do Endereçamento onde ele está. */
export function SuporteLocalFields({ form: { control }, salvo }: Props) {
  const { data: locais = [] } = useEnderecamentos();
  const [suporte, enderecamentoId] = useWatch({ control, name: ['suporte', 'enderecamentoId'] });
  const local = enderecamentoId === '' ? null : (caminhoDoLocal(enderecamentoId, locais) ?? 'o local atual');

  return (
    <>
      <div>
        <label className={LABEL_CLASS} htmlFor="arquivo-suporte">
          Suporte
        </label>
        <Controller
          name="suporte"
          control={control}
          render={({ field }) => (
            <Combobox
              id="arquivo-suporte"
              value={field.value}
              onValueChange={field.onChange}
              options={SUPORTE_OPTIONS}
            />
          )}
        />
        {suporte === SUPORTE_ARQUIVO.DIGITAL && local !== null && (
          <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
            {localParaGravar({ suporte, enderecamentoId }, salvo) === null
              ? `Arquivo digital não ocupa local físico: ${local} não será gravado.`
              : `Este Arquivo digital ainda tem um local registrado: ${local}. Para mudá-lo, escolha antes outro suporte.`}
          </p>
        )}
      </div>
      {suporte !== SUPORTE_ARQUIVO.DIGITAL && (
        <div>
          <label className={LABEL_CLASS} htmlFor="arquivo-enderecamento">
            Localização física
          </label>
          <Controller
            name="enderecamentoId"
            control={control}
            render={({ field }) => (
              <Combobox
                id="arquivo-enderecamento"
                value={field.value}
                onValueChange={field.onChange}
                options={[{ value: '', label: 'Sem local' }, ...opcoesDeLocal(locais)]}
                placeholder="Selecionar local do Endereçamento…"
              />
            )}
          />
        </div>
      )}
    </>
  );
}
