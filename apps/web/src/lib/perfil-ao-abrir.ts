import { redirect } from 'next/navigation';
import type { MeResponseDto } from '@ged/types';
import { ApiError } from './api-client';
import { fetchPerfil, PERFIL_TIMEOUT_MS } from './perfil';
import { SESSION_EXPIRED_ROUTE } from './session-expiry';

/**
 * O perfil com que o servidor abre uma página. Nulo se a API não respondeu a tempo: a página abre assim
 * mesmo. Se ela recusou o acesso, a sessão terminou, e a página não abre.
 */
export async function perfilAoAbrir(accessToken: string | undefined): Promise<MeResponseDto | null> {
  try {
    return await fetchPerfil(accessToken, AbortSignal.timeout(PERFIL_TIMEOUT_MS));
  } catch (error: unknown) {
    if (error instanceof ApiError && error.statusCode === 401) redirect(SESSION_EXPIRED_ROUTE);
    return null;
  }
}
