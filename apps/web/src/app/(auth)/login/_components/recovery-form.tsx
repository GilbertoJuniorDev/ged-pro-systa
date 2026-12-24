'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, ApiError } from '@/lib/api-client';
import { AUTH_TEXT_ACTION, AuthHeading, AuthSubmit, BackToLoginLabel } from '../../_components/auth-actions';
import { AuthField } from '../../_components/auth-field';

interface RecoveryFormProps {
  readonly onBack: () => void;
}

export function RecoveryForm({ onBack }: RecoveryFormProps) {
  const [email, setEmail] = useState('');
  const [isPending, startTransition] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => emailRef.current?.focus(), []);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await apiClient.post('/auth/forgot-password', { email });
        // Nunca dizer se o e-mail tem conta: o texto é o mesmo que a API responde.
        toast.success('Se o e-mail informado estiver cadastrado, você receberá as instruções em breve.');
        onBack();
      } catch (err) {
        if (err instanceof ApiError) {
          toast.error(err.message);
        } else {
          toast.error('Erro ao enviar o e-mail. Tente novamente.');
        }
      }
    });
  }

  return (
    <>
      <button type="button" onClick={onBack} className={`${AUTH_TEXT_ACTION} mb-6`}>
        <BackToLoginLabel />
      </button>

      <AuthHeading
        title="Recuperar senha"
        description="Digite seu e-mail abaixo. Enviaremos as instruções para você redefinir sua senha."
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        <AuthField
          ref={emailRef}
          id="recoveryEmail"
          type="email"
          label="E-mail cadastrado"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="seu@email.com.br"
          autoComplete="username"
          required
          disabled={isPending}
        />

        <AuthSubmit label="Enviar link de recuperação" pendingLabel="Enviando..." isPending={isPending} icon={Mail} />
      </form>
    </>
  );
}
