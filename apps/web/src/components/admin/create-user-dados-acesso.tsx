'use client';

import type { UseFormReturn } from 'react-hook-form';
import { CONVITE_VALIDADE_DIAS } from '@ged/types';
import { InfoNote } from '@/components/ui/info-note';
import type { CreateUserFormData } from './create-user-schema';

interface Props {
  readonly form: UseFormReturn<CreateUserFormData>;
}

export function CreateUserDadosAcesso({ form }: Props) {
  const {
    register,
    formState: { errors },
  } = form;

  return (
    <div className="space-y-5 mt-6 lg:mt-0">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dados de Acesso</p>

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
          E-mail
        </label>
        <input
          id="email"
          type="email"
          autoComplete="off"
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          placeholder="usuario@empresa.com"
          {...register('email')}
        />
        {errors.email && (
          <p className="mt-1.5 text-xs text-danger">{errors.email.message}</p>
        )}
      </div>

      <InfoNote>
        <p>
          A pessoa recebe neste e-mail um Convite para criar a própria senha. O link vale por {CONVITE_VALIDADE_DIAS} dias, uma vez só.
          Confira o endereço: ele não muda depois.
        </p>
      </InfoNote>
    </div>
  );
}
