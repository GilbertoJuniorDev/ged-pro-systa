'use client';

import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import type { AcaoNaConta } from '@ged/types';
import type { UserDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useConcessao } from '@/hooks/use-perfis';
import { useReenviarConvite, useToggleUserActive } from '@/hooks/use-users';
import { cn } from '@/lib/utils';
import { motivoParaNaoReenviar, motivoParaNaoAgirNaConta } from './perfis-do-usuario/perfis-escolhidos';
import { andamentoDoConvite, SituacaoDaConta, UltimoAcesso } from './situacao-da-conta';

const ACAO =
  'min-h-11 rounded-pill border px-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

/** O status da conta, o Convite e o último acesso, com o que se pode fazer. */
export function StatusDaConta({ user }: { readonly user: UserDto }) {
  const { data: session } = useSession();
  const router = useRouter();
  const toggleActive = useToggleUserActive();
  const reenviar = useReenviarConvite();
  const { data: concessao } = useConcessao();
  const { modoUso } = useModoUso();

  const impedimento = (acao: AcaoNaConta) => motivoParaNaoAgirNaConta(acao, user, concessao, modoUso);
  const semStatus =
    session?.user?.id === user.id
      ? 'Você não pode desativar o próprio usuário.'
      : impedimento(user.isActive ? 'desativar' : 'ativar');
  const semReenvio = user.convite ? motivoParaNaoReenviar(user, concessao, modoUso) : undefined;
  // O que esta tela mostra da pessoa vem do servidor.
  const atualizar = { onSuccess: () => router.refresh() };

  return (
    <div className="border-t border-border pt-6">
      <h4 className="mb-3 text-sm font-medium text-foreground">Status da conta</h4>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SituacaoDaConta user={user} />
        <button
          type="button"
          onClick={() => toggleActive.mutate({ id: user.id, isActive: !user.isActive }, atualizar)}
          disabled={semStatus !== undefined || toggleActive.isPending}
          className={cn(
            ACAO,
            user.isActive
              ? 'border-warning/30 text-warning hover:bg-warning/20'
              : 'border-success/30 text-success hover:bg-success/20',
          )}
        >
          {user.isActive ? 'Desativar' : 'Ativar'}
        </button>
        {user.convite && (
          <button
            type="button"
            onClick={() => reenviar.mutate(user.id, atualizar)}
            disabled={semReenvio !== undefined || reenviar.isPending}
            className={cn(ACAO, 'border-border text-foreground hover:bg-foreground/5')}
          >
            {reenviar.isPending ? 'Reenviando…' : 'Reenviar Convite'}
          </button>
        )}
      </div>
      {user.convite && <p className="mt-2 text-sm text-foreground">{andamentoDoConvite(user)}</p>}
      {[...new Set([semStatus, semReenvio])].map(
        (motivo) => motivo && <p key={motivo} className="mt-2 text-xs text-muted-foreground">{motivo}</p>,
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        Último acesso: <UltimoAcesso user={user} />
      </p>
    </div>
  );
}
