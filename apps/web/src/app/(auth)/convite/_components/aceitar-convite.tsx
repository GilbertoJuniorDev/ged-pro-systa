'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import {
  CONVITE_VALIDADE_DIAS,
  SENHA_MIN,
  SITUACAO_DO_CONVITE,
  type SituacaoDoConvite,
  type SituacaoDoConviteDto,
} from '@ged/types';
import { InfoNote } from '@/components/ui/info-note';
import { apiClient, ApiError } from '@/lib/api-client';
import { LOGIN_ROUTE } from '@/lib/session-expiry';
import { AUTH_TEXT_ACTION, AuthHeading, AuthSubmit, BackToLoginLabel } from '../../_components/auth-actions';
import { SenhaNovaForm } from '../../_components/senha-nova-form';
import { useCodigoDoLink } from '../../_components/use-codigo-do-link';

const { VALIDO, VENCIDO, USADO, INVALIDO } = SITUACAO_DO_CONVITE;

/** Sem resposta da API: não se sabe se o Convite vale. */
const SEM_RESPOSTA = 'SEM_RESPOSTA';

type Estado = SituacaoDoConvite | typeof SEM_RESPOSTA | undefined;

const PEDIR_OUTRO = 'Peça outro Convite a quem cuida dos usuários na sua empresa.';

/** O que dizer de um link que não serve, sem nada sobre a pessoa. */
const RECUSAS: Readonly<Record<Exclude<SituacaoDoConvite, typeof VALIDO>, { titulo: string; texto: string }>> = {
  [VENCIDO]: { titulo: 'Este Convite venceu', texto: `O link vale por ${CONVITE_VALIDADE_DIAS} dias. ${PEDIR_OUTRO}` },
  [USADO]: {
    titulo: 'Este Convite já foi usado',
    texto: 'Entre com a senha que você criou. Se não a lembra, use "Esqueceu a senha?" na tela de login.',
  },
  [INVALIDO]: {
    titulo: 'Este Convite não vale',
    texto: `O link pode estar incompleto, ou ter sido trocado por um mais novo. Confira o último e-mail que você recebeu. ${PEDIR_OUTRO}`,
  },
};

const situacaoNoErro = (error: unknown): SituacaoDoConvite | undefined =>
  error instanceof ApiError ? (error.details as Partial<SituacaoDoConviteDto> | undefined)?.situacao : undefined;

export function AceitarConvite() {
  const codigo = useCodigoDoLink('codigo');
  const router = useRouter();
  const { data: session } = useSession();
  const [estado, setEstado] = useState<Estado>();
  const [isPending, startTransition] = useTransition();
  const [isChecking, startChecking] = useTransition();

  const verificar = useCallback(async (): Promise<Estado> => {
    if (!codigo) return INVALIDO;
    try {
      return (await apiClient.post<SituacaoDoConviteDto>('/convites/verificar', { codigo })).situacao;
    } catch (error) {
      // 400: o código está tão estragado que a API nem o procura.
      return error instanceof ApiError && error.statusCode === 400 ? INVALIDO : SEM_RESPOSTA;
    }
  }, [codigo]);

  useEffect(() => {
    if (codigo === undefined) return;
    let atual = true;
    setEstado(undefined);
    void verificar().then((lido) => {
      if (atual) setEstado(lido);
    });
    return () => {
      atual = false;
    };
  }, [codigo, verificar]);

  function aceitar(senha: string) {
    startTransition(async () => {
      try {
        await apiClient.post('/convites/aceitar', { codigo, senha });
      } catch (error) {
        const situacao = situacaoNoErro(error);
        if (situacao) setEstado(situacao);
        else if (error instanceof ApiError) toast.error(error.message);
        else toast.error('O sistema não respondeu. Tente de novo em instantes.');
        return;
      }
      // Sem isso, quem estava logado aqui seguiria conectado no lugar da pessoa.
      if (session) await signOut({ redirect: false }).catch(() => undefined);
      toast.success('Senha criada. Entre com o seu e-mail e a nova senha.');
      router.push(LOGIN_ROUTE);
    });
  }

  if (estado === undefined) {
    return (
      <div role="status">
        <span className="sr-only">Conferindo o Convite…</span>
        <div aria-hidden="true" className="h-64 animate-pulse rounded-control bg-foreground/5" />
      </div>
    );
  }

  if (estado === SEM_RESPOSTA) {
    return (
      <>
        <AuthHeading title="Não foi possível conferir o Convite" description="O sistema não respondeu. Tente de novo em instantes." />
        <AuthSubmit
          type="button"
          label="Tentar de novo"
          pendingLabel="Conferindo..."
          isPending={isChecking}
          onClick={() => startChecking(async () => setEstado(await verificar()))}
        />
      </>
    );
  }

  if (estado !== VALIDO) {
    const { titulo, texto } = RECUSAS[estado];
    return (
      <>
        <AuthHeading title={titulo} description={texto} />
        <Link href={LOGIN_ROUTE} className={AUTH_TEXT_ACTION}>
          <BackToLoginLabel />
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Crie a sua senha" description={`Use ao menos ${SENHA_MIN} caracteres, com letra maiúscula, minúscula e número. Só você vai conhecê-la.`} />
      {session?.user && (
        <div className="mb-6">
          <InfoNote>
            <p>
              {session.user.name ?? 'Alguém'} está com a sessão aberta neste navegador. Ela termina quando você criar a senha.
            </p>
          </InfoNote>
        </div>
      )}
      <SenhaNovaForm submitLabel="Criar senha" pendingLabel="Criando..." isPending={isPending} onSubmit={aceitar} />
    </>
  );
}
