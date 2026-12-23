'use client';

import { useTransition } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, ApiError } from '@/lib/api-client';
import { AUTH_TEXT_ACTION, AuthHeading, AuthSubmit, BackToLoginLabel } from '../../_components/auth-actions';
import { PasswordField } from '../../_components/auth-field';

const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'A senha deve ter pelo menos 8 caracteres')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
        'A senha deve conter pelo menos 1 letra maiúscula, 1 minúscula e 1 número',
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  });

type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordFormData>({ resolver: zodResolver(resetPasswordSchema) });

  if (!token) {
    return (
      <>
        <AuthHeading title="Redefinir senha" description="Para criar uma nova senha, abra o link que enviamos por e-mail." />
        <p className="mb-6 rounded-control border border-danger/30 bg-danger/10 px-4 py-4 text-sm text-danger">
          Link inválido ou expirado. Solicite um novo link de recuperação.
        </p>
        <Link href="/login" className={AUTH_TEXT_ACTION}>
          <BackToLoginLabel />
        </Link>
      </>
    );
  }

  function onSubmit(data: ResetPasswordFormData) {
    startTransition(async () => {
      try {
        await apiClient.post('/auth/reset-password', {
          token,
          newPassword: data.newPassword,
        });
        toast.success('Senha redefinida com sucesso! Redirecionando para o login...');
        router.push('/login');
      } catch (err) {
        if (err instanceof ApiError) {
          toast.error(err.message);
        } else {
          toast.error('Erro ao redefinir a senha. Tente novamente.');
        }
      }
    });
  }

  return (
    <>
      <Link href="/login" className={`${AUTH_TEXT_ACTION} mb-6`}>
        <BackToLoginLabel />
      </Link>

      <AuthHeading title="Redefinir senha" description="Crie uma nova senha para sua conta." />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <PasswordField
          {...register('newPassword')}
          id="newPassword"
          label="Nova senha"
          placeholder="Mínimo 8 caracteres"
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

        <AuthSubmit label="Redefinir senha" pendingLabel="Redefinindo..." isPending={isPending} icon={Lock} />
      </form>
    </>
  );
}
