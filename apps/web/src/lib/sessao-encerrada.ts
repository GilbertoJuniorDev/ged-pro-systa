import { cookies } from 'next/headers';
import type { JWT } from 'next-auth/jwt';

/**
 * A última sessão de que se saiu neste navegador. Toda resposta do servidor da web regrava o cookie da
 * sessão, e uma que já estava a caminho pode chegar depois do "Sair": com este outro cookie, que nenhuma
 * delas toca, a sessão encerrada não volta a valer. Fica também quando outra pessoa entra.
 */
const COOKIE = 'ged.sessao-encerrada';
/** Tanto quanto o cookie da sessão, no Auth.js. */
const MAX_AGE_S = 30 * 24 * 60 * 60;

export async function foiEncerrada({ sessaoId }: JWT): Promise<boolean> {
  return typeof sessaoId === 'string' && (await cookies()).get(COOKIE)?.value === sessaoId;
}

export async function anotarEncerrada({ sessaoId }: JWT): Promise<void> {
  if (typeof sessaoId !== 'string') return;
  (await cookies()).set(COOKIE, sessaoId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: MAX_AGE_S });
}
