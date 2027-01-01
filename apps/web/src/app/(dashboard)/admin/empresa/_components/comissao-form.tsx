'use client';

import { useId } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { ConfiguracaoDaAvaliacao } from '@ged/types';
import { Checkbox } from '@/components/ui/checkbox';
import { useSalvarComissao } from '@/hooks/use-comissao';
import { CampoDaComissao } from './campo-da-comissao';
import { useDirtyForm } from './dirty-forms';
import { MembrosDaComissao } from './membros-da-comissao';

const PRAZO_INVALIDO = 'Informe um número inteiro de 1 a 365';

const schema = z.object({
  comissao: z.array(
    z.object({
      nome: z.string().trim().min(1, 'Informe o nome').max(150, 'Use até 150 caracteres'),
      cargo: z.string().trim().min(1, 'Informe o cargo').max(150, 'Use até 150 caracteres'),
    }),
  ),
  editalObrigatorio: z.boolean(),
  prazo: z
    .string()
    .trim()
    .regex(/^\d+$/, PRAZO_INVALIDO)
    .refine((dias) => Number(dias) >= 1 && Number(dias) <= 365, PRAZO_INVALIDO),
});

export type DadosDaComissao = z.infer<typeof schema>;

const paraOForm = ({ comissao, editalObrigatorio, editalPrazoDias }: ConfiguracaoDaAvaliacao): DadosDaComissao => ({
  comissao: comissao.map(({ nome, cargo }) => ({ nome, cargo })),
  editalObrigatorio,
  prazo: String(editalPrazoDias),
});

export function ComissaoForm({ configuracao }: { readonly configuracao: ConfiguracaoDaAvaliacao }) {
  const salvar = useSalvarComissao();
  const dica = useId();
  const { register, control, handleSubmit, reset, formState } = useForm<DadosDaComissao>({
    resolver: zodResolver(schema),
    defaultValues: paraOForm(configuracao),
  });
  useDirtyForm(formState.isDirty);

  const enviar = ({ prazo, ...dados }: DadosDaComissao) => {
    salvar.mutate(
      { ...dados, editalPrazoDias: Number(prazo) },
      { onSuccess: (salva) => reset(paraOForm(salva)) },
    );
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit(enviar)}
      aria-label="Comissão de avaliação"
      className="max-w-5xl rounded-card border border-border bg-surface p-4 shadow-sm sm:p-6"
    >
      <fieldset disabled={salvar.isPending} className="min-w-0 space-y-8">
        <MembrosDaComissao control={control} register={register} erros={formState.errors.comissao} />

        <section className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">Edital</h2>
          <Controller
            control={control}
            name="editalObrigatorio"
            render={({ field }) => (
              <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
                <Checkbox
                  ref={field.ref}
                  checked={field.value}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(event.target.checked)}
                  aria-describedby={dica}
                />
                Exigir Edital antes da Eliminação
              </label>
            )}
          />
          <p id={dica} className="text-sm text-muted-foreground">
            Com a exigência, a execução só abre depois do prazo do Edital. Sem ela, a Listagem aprovada já pode ser
            executada.
          </p>
          <CampoDaComissao
            label="Prazo do Edital, em dias"
            inputMode="numeric"
            className="max-w-xs"
            erro={formState.errors.prazo?.message}
            {...register('prazo')}
          />
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-11 rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60"
          >
            {salvar.isPending ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
