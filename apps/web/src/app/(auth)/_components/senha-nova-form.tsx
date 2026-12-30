'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock } from 'lucide-react';
import { SENHA_MIN } from '@ged/types';
import { senhaNovaSchema, type SenhaNovaFormData } from '@/lib/senha-nova';
import { AuthSubmit } from './auth-actions';
import { PasswordField } from './auth-field';

interface SenhaNovaFormProps {
  readonly submitLabel: string;
  readonly pendingLabel: string;
  readonly isPending: boolean;
  readonly onSubmit: (senha: string) => void;
}

/** A pessoa cria a própria senha: na recuperação e ao aceitar o Convite. */
export function SenhaNovaForm({ submitLabel, pendingLabel, isPending, onSubmit }: SenhaNovaFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SenhaNovaFormData>({ resolver: zodResolver(senhaNovaSchema) });

  return (
    <form onSubmit={handleSubmit(({ newPassword }) => onSubmit(newPassword))} className="space-y-5" noValidate>
      <PasswordField
        {...register('newPassword')}
        id="newPassword"
        label="Nova senha"
        placeholder={`Mínimo ${SENHA_MIN} caracteres`}
        autoComplete="new-password"
        disabled={isPending}
        error={errors.newPassword?.message}
      />
      <PasswordField
        {...register('confirmPassword')}
        id="confirmPassword"
        label="Confirmar nova senha"
        placeholder="Repita a nova senha"
        autoComplete="new-password"
        disabled={isPending}
        error={errors.confirmPassword?.message}
      />

      <AuthSubmit label={submitLabel} pendingLabel={pendingLabel} isPending={isPending} icon={Lock} />
    </form>
  );
}
