'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session } from 'next-auth';
import { getSession, useSession } from 'next-auth/react';
import { setUnauthorizedHandler } from '@/lib/api-client';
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

let renovacao: Promise<Session | null> | null = null;

/**
 * Força GET /api/auth/session → roda o callback `jwt` → tenta o refresh. Várias queries falhando
 * juntas partilham uma única revalidação.
 * Refresh OK: era só o access token vencido, e o broadcast atualiza os hooks.
 * Refresh falhou: `session.error` chega e o provider redireciona.
 */
function revalidar(): Promise<Session | null> {
  renovacao ??= getSession().finally(() => {
    renovacao = null;
  });
  return renovacao;
}

/**
 * O token com que repetir o pedido recusado. Só um token novo e da mesma pessoa: outra pode ter entrado
 * noutra aba, e o pedido não é dela.
 */
async function tokenRenovado(recusado: string | undefined): Promise<string | undefined> {
  const session = await revalidar().catch(() => null);
  const novo = session?.error ? undefined : session?.user?.accessToken;
  if (!recusado || !novo || novo === recusado) return undefined;
  const dono = donoDoToken(recusado);
  return dono !== undefined && dono === donoDoToken(novo) ? novo : undefined;
}

/**
 * Guard client-side da sessão expirada. Renderiza `null` — somente efeito colateral.
 *
 * Complementa o guard de `middleware.ts`: o middleware cobre navegações (server-side,
 * sem flash); este cobre a aba parada, que não navega e por isso nunca passa por lá.
 */
export function SessionExpiryProvider(): null {
  const { data: session } = useSession();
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

  return null;
}
