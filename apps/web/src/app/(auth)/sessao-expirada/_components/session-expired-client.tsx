'use client';

import { Clock, LogIn } from 'lucide-react';
import { AuthSubmit } from '../../_components/auth-actions';
import { AuthShell } from '../../_components/auth-shell';
import { useSessionCountdown } from './use-session-countdown';

const COUNTDOWN_SECONDS = 5;

export function SessionExpiredClient() {
  const { secondsLeft, isRedirecting, redirectNow } = useSessionCountdown(COUNTDOWN_SECONDS);
  const progress = ((COUNTDOWN_SECONDS - secondsLeft) / COUNTDOWN_SECONDS) * 100;

  return (
    <AuthShell>
      <div className="flex flex-col items-center text-center">
        {/* Cor nunca é o único sinal: ícone e título dizem o mesmo. */}
        <span className="flex size-12 items-center justify-center rounded-control text-warning ring-1 ring-inset ring-warning/40">
          <Clock className="size-6" strokeWidth={1.5} aria-hidden="true" />
        </span>

        {/*
          role="status": ao chegar por router.replace (navegação client-side) o
          leitor de tela não relê a página sozinho — a live region é o que anuncia.
        */}
        <div role="status" className="mt-4">
          <h1 className="text-2xl font-bold text-foreground">Sua sessão expirou</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Por segurança, sua sessão foi encerrada. Isso acontece após um período sem uso ou
            quando a senha da conta é alterada. Entre novamente para continuar.
          </p>
        </div>

        {/*
          aria-hidden na contagem: não metralhar o leitor de tela a cada segundo —
          a mensagem acima já foi anunciada e o botão está disponível desde t=0.
        */}
        <p aria-hidden="true" className="mt-6 text-sm font-medium text-muted-foreground">
          {isRedirecting ? 'Redirecionando…' : `Redirecionando para a tela de login em ${secondsLeft}s`}
        </p>
        <div aria-hidden="true" className="mb-6 mt-3 h-1.5 w-full overflow-hidden rounded-pill bg-border">
          <div
            className="h-full rounded-pill bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
            style={{ width: `${progress}%` }}
          />
        </div>

        <AuthSubmit
          type="button"
          onClick={redirectNow}
          label="Entrar novamente"
          pendingLabel="Redirecionando…"
          isPending={isRedirecting}
          icon={LogIn}
        />
      </div>
    </AuthShell>
  );
}
