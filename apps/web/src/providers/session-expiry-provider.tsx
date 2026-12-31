'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session } from 'next-auth';
import { getCsrfToken, getSession, useSession } from 'next-auth/react';
import { setUnauthorizedHandler } from '@/lib/api-client';
import { recarregarEm } from '@/lib/recarregar';
import { SESSION_ERROR, SESSION_EXPIRED_ROUTE } from '@/lib/session-expiry';

/** Rotas que NUNCA devem exibir a tela de sessão expirada. */
const EXEMPT_PREFIXES: readonly string[] = [
  '/portal', // portal público — visitante anônimo jamais vê esta tela
  '/login',
  '/reset-password',
  '/convite',
  SESSION_EXPIRED_ROUTE, // a própria tela: evita loop de redirect
];

function isExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** De quem é um token da API; `undefined` se não der para ler. */
function donoDoToken(token: string): string | undefined {
  try {
    const [, payload = ''] = token.split('.');
    const { sub } = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))) as { sub?: string };
    return sub;
  } catch {
    return undefined;
  }
}

interface Renovacao {
  readonly recusado: string | undefined;
  readonly sessao: Promise<Session | null>;
}

let renovacao: Renovacao | null = null;

/** Conta ao servidor da web que a API recusou este token: ele o renova mesmo que, no relógio dele, ainda valha. */
async function avisarRecusa(tokenRecusado: string): Promise<void> {
  await fetch('/api/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csrfToken: await getCsrfToken(), data: { tokenRecusado } }),
  });
}

/**
 * Relê a sessão: GET /api/auth/session → callback `jwt` → refresh, se o token venceu. Se a API recusou
 * o token, avisa antes. Várias queries recusadas juntas partilham uma única renovação, e duas nunca
 * correm ao mesmo tempo: usariam o mesmo refresh token.
 * Refresh OK: era só o access token vencido, e o broadcast atualiza os hooks.
 * Refresh falhou: `session.error` chega e o provider redireciona.
 */
function revalidar(recusado: string | undefined): Promise<Session | null> {
  if (renovacao && (recusado === undefined || recusado === renovacao.recusado)) return renovacao.sessao;

  const reler = async (): Promise<Session | null> => {
    if (recusado) await avisarRecusa(recusado);
    return getSession();
  };
  const atual: Renovacao = {
    recusado,
    sessao: (renovacao ? renovacao.sessao.then(reler, reler) : reler()).finally(() => {
      if (renovacao === atual) renovacao = null;
    }),
  };
  renovacao = atual;
  return atual.sessao;
}

/**
 * O token com que repetir o pedido recusado. Só um token novo e da mesma pessoa: outra pode ter entrado
 * noutra aba, e o pedido não é dela.
 */
async function tokenRenovado(recusado: string | undefined): Promise<string | undefined> {
  const session = await revalidar(recusado).catch(() => null);
  const novo = session?.error ? undefined : session?.user?.accessToken;
  if (!recusado || !novo || novo === recusado) return undefined;
  const dono = donoDoToken(recusado);
  return dono !== undefined && dono === donoDoToken(novo) ? novo : undefined;
}

/** O servidor confirma que não há sessão? Uma falha de rede também a faz parecer acabada, e não conta. */
async function sessaoAcabou(): Promise<boolean> {
  try {
    const resposta = await fetch('/api/auth/session', { cache: 'no-store' });
    return resposta.ok && (await resposta.json()) === null;
  } catch {
    return false;
  }
}

/**
 * Guard client-side da sessão expirada. Renderiza `null` — somente efeito colateral.
 *
 * Complementa o guard de `middleware.ts`: o middleware cobre navegações (server-side,
 * sem flash); este cobre a aba parada, que não navega e por isso nunca passa por lá.
 */
export function SessionExpiryProvider(): null {
  const { data: session, status } = useSession();
  /** De quem é o que esta aba mostra. */
  const dono = useRef<string | undefined>(undefined);
  const pessoa = session?.user?.id;
  const router = useRouter();
  const pathname = usePathname();
  const exempt = isExempt(pathname);

  useEffect(() => {
    if (exempt) return;

    setUnauthorizedHandler(tokenRenovado);
    return () => setUnauthorizedHandler(null);
  }, [exempt]);

  useEffect(() => {
    if (exempt) return;

    if (session?.error === SESSION_ERROR.REFRESH_TOKEN) {
      // `replace`, não `push`: o Back não deve voltar para a tela quebrada.
      router.replace(SESSION_EXPIRED_ROUTE);
    }
  }, [session?.error, exempt, router]);

  // Sair, ou entrar com outra conta, em outra aba: o next-auth avisa esta, que não navegaria sozinha.
  useEffect(() => {
    if (exempt) return;
    if (status === 'authenticated' && pessoa) {
      if (dono.current && dono.current !== pessoa) recarregarEm('/');
      dono.current = pessoa;
    } else if (status === 'unauthenticated' && dono.current) {
      void sessaoAcabou().then((acabou) => {
        if (acabou) recarregarEm('/login');
      });
    }
  }, [status, pessoa, exempt]);

  return null;
}
