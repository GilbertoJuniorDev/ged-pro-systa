'use client';

import { useEffect, useRef, useTransition } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { SENHA_MIN } from '@ged/types';
import { FALHA_NO_LOGIN, mensagemDaFalhaNoLogin } from '@/lib/falha-no-login';
import { rememberedDepartments } from '@/lib/last-department';
import { SENHA_CURTA } from '@/lib/senha-nova';
import type { LoginFormData } from '@/types';
import { Checkbox } from '@/components/ui/checkbox';
import { AUTH_TEXT_ACTION, AuthHeading, AuthSubmit } from '../../_components/auth-actions';
import { AuthField, PasswordField } from '../../_components/auth-field';

const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(SENHA_MIN, SENHA_CURTA),
  rememberMe: z.boolean(),
});

interface LoginFormProps {
  readonly onForgotPassword: () => void;
  /** Quem volta da recuperação retoma o foco no botão que a abriu. */
  readonly focusForgotPassword?: boolean;
}

export function LoginForm({ onForgotPassword, focusForgotPassword = false }: LoginFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const forgotPasswordRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusForgotPassword) forgotPasswordRef.current?.focus();
  }, [focusForgotPassword]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { rememberMe: false },
  });

  function onSubmit(data: LoginFormData) {
    startTransition(async () => {
      const result = await signIn('credentials', {
        email: data.email,
        password: data.password,
        rememberMe: String(data.rememberMe),
        lastDepartments: rememberedDepartments(),
        redirect: false,
        // Sem resposta nem do servidor web.
      }).catch(() => ({ error: 'network', code: FALHA_NO_LOGIN.INDISPONIVEL }));
      if (result?.error) {
        toast.error(mensagemDaFalhaNoLogin(result.code));
      } else {
        // Sem um departamento já resolvido, o middleware leva à seleção.
        router.push('/');
      }
    });
  }

  return (
    <>
      <AuthHeading title="Bem-vindo de volta" description="Insira suas credenciais para acessar o sistema." />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <AuthField
          {...register('email')}
          id="email"
          type="email"
          label="E-mail corporativo"
          data-testid="email"
          placeholder="seu@email.com.br"
          autoComplete="username"
          error={errors.email?.message}
        />

        <PasswordField
          {...register('password')}
          id="password"
          label="Senha"
          data-testid="password"
          placeholder="••••••••"
          autoComplete="current-password"
          error={errors.password?.message}
          labelAction={
            <button ref={forgotPasswordRef} type="button" onClick={onForgotPassword} className={AUTH_TEXT_ACTION}>
              Esqueceu a senha?
            </button>
          }
        />

        <label htmlFor="remember" className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground">
          <Controller
            name="rememberMe"
            control={control}
            render={({ field }) => (
              <Checkbox id="remember" checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />
            )}
          />
          Lembrar de mim neste dispositivo
        </label>

        <AuthSubmit data-testid="submit" label="Entrar no sistema" pendingLabel="Entrando..." isPending={isPending} />
      </form>
    </>
  );
}
