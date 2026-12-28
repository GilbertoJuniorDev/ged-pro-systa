'use client';

import type { UseFormReturn } from 'react-hook-form';
import { PasswordStrengthBar, PasswordStrengthCriteria } from '@/components/ui/password-strength';
import type { CreateUserFormData } from './create-user-schema';

interface Props {
  readonly form: UseFormReturn<CreateUserFormData>;
}

export function CreateUserDadosAcesso({ form }: Props) {
  const {
    register,
    watch,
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
          autoComplete="email"
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          placeholder="usuario@empresa.com"
          {...register('email')}
        />
        {errors.email && (
          <p className="mt-1.5 text-xs text-danger">{errors.email.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-foreground mb-1">
          Senha
        </label>
        <PasswordStrengthBar password={watch('password') ?? ''} />
        <input
          id="password"
          type="password"
          autoComplete="new-password"
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          placeholder="Mínimo 8 caracteres"
          {...register('password')}
        />
        <PasswordStrengthCriteria password={watch('password') ?? ''} />
        {errors.password && (
          <p className="mt-1.5 text-xs text-danger">{errors.password.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="confirmPassword" className="block text-sm font-medium text-foreground mb-1.5">
          Confirmar senha
        </label>
        <input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          className="w-full bg-background border border-border text-foreground placeholder:text-muted-foreground rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:border-transparent transition-colors"
          placeholder="Repita a senha"
          {...register('confirmPassword')}
        />
        {errors.confirmPassword && (
          <p className="mt-1.5 text-xs text-danger">{errors.confirmPassword.message}</p>
        )}
      </div>
    </div>
  );
}
