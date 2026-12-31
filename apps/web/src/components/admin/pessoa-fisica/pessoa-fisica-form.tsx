'use client';

import { useEffect, useMemo } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { formatCpf, isValidCpf, stripCpfMask } from '@ged/utils';
import type { PhysicalPersonDto } from '@/types';
import { nomeAEnviar, nomeEditadoSchema } from '../nome-da-pessoa';
import { useCreatePhysicalPerson, useUpdatePhysicalPerson } from '@/hooks/use-physical-person';

// CPF opcional. O já guardado (`cpfAtual`) não é conferido de novo: cadastros antigos podem ter um
// que não confere, e isso não pode impedir de editar o resto.
const criarSchema = (cpfAtual: string, nomeAtual: string, sobrenomeAtual: string) =>
  z.object({
    nome: nomeEditadoSchema(nomeAtual, 'Mínimo 2 caracteres'),
    sobrenome: nomeEditadoSchema(sobrenomeAtual, 'Mínimo 2 caracteres'),
    cpf: z.string().refine((valor) => {
      const digitos = stripCpfMask(valor);
      return digitos === '' || digitos === cpfAtual || isValidCpf(digitos);
    }, 'CPF inválido'),
  });

type FormData = z.infer<ReturnType<typeof criarSchema>>;

interface Props {
  userId: string;
  existingData?: PhysicalPersonDto;
}

export function PessoaFisicaForm({ userId, existingData }: Props) {
  const create = useCreatePhysicalPerson(userId);
  const update = useUpdatePhysicalPerson(userId);
  const isPending = create.isPending || update.isPending;
  const cpfAtual = stripCpfMask(existingData?.cpf ?? '');
  const nomeAtual = existingData?.nome ?? '';
  const sobrenomeAtual = existingData?.sobrenome ?? '';
  const resolver = useMemo(
    () => zodResolver(criarSchema(cpfAtual, nomeAtual, sobrenomeAtual)),
    [cpfAtual, nomeAtual, sobrenomeAtual],
  );

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<FormData>({
    resolver,
    defaultValues: {
      nome: '',
      sobrenome: '',
      cpf: '',
    },
  });

  useEffect(() => {
    if (existingData) {
      reset({
        nome: existingData.nome,
        sobrenome: existingData.sobrenome,
        cpf: formatCpf(existingData.cpf ?? ''),
      });
    }
  }, [existingData, reset]);

  function onSubmit({ nome, sobrenome, cpf }: FormData) {
    const digitos = stripCpfMask(cpf);
    const novoCpf = digitos === '' ? null : digitos;
    if (existingData) {
      update.mutate({ nome: nomeAEnviar(nome), sobrenome: nomeAEnviar(sobrenome), ...(digitos !== cpfAtual && { cpf: novoCpf }) });
    } else {
      create.mutate({ nome, sobrenome, cpf: novoCpf });
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Nome <span className="text-danger">*</span></label>
          <input
            {...register('nome')}
            className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
        </div>
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Sobrenome <span className="text-danger">*</span></label>
          <input
            {...register('sobrenome')}
            className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {errors.sobrenome && <p className="text-danger text-xs mt-1">{errors.sobrenome.message}</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="pf-cpf" className="block text-sm text-muted-foreground mb-1">CPF (opcional)</label>
          <Controller
            name="cpf"
            control={control}
            render={({ field }) => (
              <input
                {...field}
                id="pf-cpf"
                placeholder="000.000.000-00"
                maxLength={14}
                onChange={(e) => field.onChange(formatCpf(e.target.value))}
                className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            )}
          />
          {errors.cpf && <p className="text-danger text-xs mt-1">{errors.cpf.message}</p>}
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="px-5 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
        >
          {isPending ? 'Salvando…' : existingData ? 'Atualizar' : 'Criar perfil'}
        </button>
      </div>
    </form>
  );
}
