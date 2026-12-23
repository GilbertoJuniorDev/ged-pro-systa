'use client';

import { Controller, type UseFormReturn } from 'react-hook-form';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import type { CreateUserFormData } from './create-user-schema';

interface Props {
  readonly form: UseFormReturn<CreateUserFormData>;
}

export function CreateUserDadosPessoais({ form }: Props) {
  const {
    register,
    control,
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
          CPF <span className="text-muted-foreground font-normal">(somente números)</span>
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

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="pf-dataNascimento" className="block text-sm font-medium text-foreground mb-1.5">
            Data de nascimento
          </label>
          <Controller
            name="pessoaFisica.dataNascimento"
            control={control}
            render={({ field }) => (
              <DatePicker
                id="pf-dataNascimento"
                value={field.value}
                onChange={field.onChange}
                placeholder="DD/MM/AAAA"
                error={!!errors.pessoaFisica?.dataNascimento}
              />
            )}
          />
          {errors.pessoaFisica?.dataNascimento && (
            <p className="mt-1.5 text-xs text-danger">{errors.pessoaFisica.dataNascimento.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="pf-sexo" className="block text-sm font-medium text-foreground mb-1.5">
            Sexo
          </label>
          <Controller
            name="pessoaFisica.sexo"
            control={control}
            render={({ field }) => (
              <Combobox
                id="pf-sexo"
                value={field.value}
                onValueChange={field.onChange}
                placeholder="Selecionar…"
                error={!!errors.pessoaFisica?.sexo}
                options={[
                  { value: 'M', label: 'Masculino' },
                  { value: 'F', label: 'Feminino' },
                  { value: 'O', label: 'Outro' },
                ]}
              />
            )}
          />
          {errors.pessoaFisica?.sexo && (
            <p className="mt-1.5 text-xs text-danger">{errors.pessoaFisica.sexo.message}</p>
          )}
        </div>
      </div>
    </div>
  );
}
