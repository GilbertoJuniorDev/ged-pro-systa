'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { apiClient, ApiError } from '@/lib/api-client';
import { AUTH_TEXT_ACTION, AuthHeading, BackToLoginLabel } from '../../_components/auth-actions';
import { SenhaNovaForm } from '../../_components/senha-nova-form';
import { useCodigoDoLink } from '../../_components/use-codigo-do-link';

export function ResetPasswordForm() {
  const router = useRouter();
  const token = useCodigoDoLink('token');

  const [isPending, startTransition] = useTransition();

  if (token === undefined) return <div className="h-64 animate-pulse rounded-control bg-foreground/5" />;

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

  function salvar(newPassword: string) {
    startTransition(async () => {
      try {
        await apiClient.post('/auth/reset-password', { token, newPassword });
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

      <SenhaNovaForm submitLabel="Redefinir senha" pendingLabel="Redefinindo..." isPending={isPending} onSubmit={salvar} />
    </>
  );
}
