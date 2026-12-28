'use client';

import type { UseFormReturn } from 'react-hook-form';
import type { CreateUserFormData } from './create-user-schema';

interface Props {
  readonly form: UseFormReturn<CreateUserFormData>;
}

export function CreateUserDadosPessoais({ form }: Props) {
  const {
    register,
    formState: { errors },
  } = form;

  return (
    <div className="space-y-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dados Pessoais</p>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="pf-nome" className="block text-sm font-medium text-foreground mb-1.5">
            Nome
          </label>
          <input
            id="pf-nome"
            type="text"
            autoComplete="given-name"
            className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
            placeholder="Ex: Ana"
            {...register('pessoaFisica.nome')}
          />
          {errors.pessoaFisica?.nome && (
            <p className="mt-1.5 text-xs text-danger">{errors.pessoaFisica.nome.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="pf-sobrenome" className="block text-sm font-medium text-foreground mb-1.5">
            Sobrenome
          </label>
          <input
            id="pf-sobrenome"
            type="text"
            autoComplete="family-name"
            className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
            placeholder="Ex: Souza"
            {...register('pessoaFisica.sobrenome')}
          />
          {errors.pessoaFisica?.sobrenome && (
            <p className="mt-1.5 text-xs text-danger">{errors.pessoaFisica.sobrenome.message}</p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="pf-cpf" className="block text-sm font-medium text-foreground mb-1.5">
          CPF <span className="text-muted-foreground font-normal">(opcional, somente números)</span>
        </label>
        <input
          id="pf-cpf"
          type="text"
          inputMode="numeric"
          maxLength={11}
          autoComplete="off"
          spellCheck={false}
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          placeholder="00000000000"
          {...register('pessoaFisica.cpf')}
        />
        {errors.pessoaFisica?.cpf && (
          <p className="mt-1.5 text-xs text-danger">{errors.pessoaFisica.cpf.message}</p>
        )}
      </div>
    </div>
  );
}
