'use client';

import { Controller, type UseFormReturn } from 'react-hook-form';
import type { ResponsavelArquivoDto } from '@/types';
import { useResponsaveisArquivo } from '@/hooks/use-arquivos';
import { Combobox } from '@/components/ui/combobox';
import { LABEL_CLASS } from '@/components/ui/form-styles';
import type { ArquivoFormData } from './arquivo-form';

interface Props {
  readonly form: UseFormReturn<ArquivoFormData>;
  readonly atual: ResponsavelArquivoDto | null;
}

/** À parte porque só busca as opções para quem pode editar os dados. */
export function ResponsavelField({ form: { control }, atual }: Props) {
  const { data: responsaveis = [] } = useResponsaveisArquivo();
  const foraDaLista = atual && !responsaveis.some((r) => r.id === atual.id);

  return (
    <div className="min-w-0">
      <label className={LABEL_CLASS} htmlFor="arquivo-responsavel">
        Responsável
      </label>
      <Controller
        name="responsavelId"
        control={control}
        render={({ field }) => (
          <Combobox
            id="arquivo-responsavel"
            value={field.value}
            onValueChange={field.onChange}
            options={[
              { value: '', label: 'Sem responsável' },
              ...[...responsaveis, ...(foraDaLista ? [atual] : [])].map((r) => ({
                value: r.id,
                label: r.nome,
              })),
            ]}
            placeholder="Selecionar responsável…"
          />
        )}
      />
    </div>
  );
}
