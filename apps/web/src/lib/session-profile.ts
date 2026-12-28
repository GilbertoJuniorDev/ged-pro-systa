import type { JWT } from 'next-auth/jwt';
import type { MeResponseDto, ModoUso, PermissaoDaEmpresa } from '@ged/types';
import { findActiveDepartment, resolveSelection } from './active-department';
import type { DepartmentSelection, SessionDepartment } from './active-department';
import { apiClient } from './api-client';

/**
 * Perfil guardado no token da sessão: função, permissões, módulos, departamentos e Modo de uso, como em
 * `GET /auth/me`. É relido de tempos em tempos para que ninguém continue num departamento
 * inativado ou do qual foi desvinculado.
 */
const PROFILE_MAX_AGE_MS = 60_000;

/** A releitura acontece dentro da navegação: uma API que não responde não pode segurá-la. */
export const PROFILE_TIMEOUT_MS = 3_000;

export function isProfileStale(token: JWT): boolean {
  const checkedAt = token.profileCheckedAt;
  return typeof checkedAt !== 'number' || Date.now() - checkedAt >= PROFILE_MAX_AGE_MS;
}

/**
 * Aplica a troca pedida, se o usuário tem o departamento, e descarta escolha sem acesso. De cada
 * departamento fica só o que cabe no cookie. Login, releitura e troca passam todos por aqui.
 */
export function selectDepartment(token: JWT, requestedId?: unknown): JWT {
  // `viewMode` é das sessões antigas: a visão sem departamento não existe mais.
  const { viewMode: _viewMode, ...rest } = token;
  const session = rest as JWT & DepartmentSelection;
  const current = {
    ...session,
    departamentos: session.departamentos?.map(({ id, nome }): SessionDepartment => ({ id, nome })),
  };
  const requested =
    typeof requestedId === 'string'
      ? findActiveDepartment({ ...current, selectedDepartmentId: requestedId })
      : null;
  return { ...current, selectedDepartmentId: requested?.id ?? resolveSelection(current) };
}

/**
 * `useSession().update(dados)`: relê o perfil e aplica o que a tela pediu. O nome vem de quem o
 * acabou de gravar, porque `GET /auth/me` não o traz.
 */
export async function updateSession(token: JWT, requested: unknown): Promise<JWT> {
  const { name, selectedDepartmentId } = (requested ?? {}) as Readonly<Record<string, unknown>>;
  const fresh = await refreshProfile(token);
  return selectDepartment(
    typeof name === 'string' && name !== '' ? { ...fresh, name } : fresh,
    selectedDepartmentId,
  );
}

/** O que o token acrescenta a `session.user`. */
export function sessionUserOf(token: JWT) {
  return {
    id: token.sub,
    sub: token.sub,
    accessToken: token.accessToken as string,
    role: token.role as string,
    permissoes: (token.permissoes ?? []) as string[],
    permissoesDaEmpresa: (token.permissoesDaEmpresa ?? []) as PermissaoDaEmpresa[],
    modulos: (token.modulos ?? []) as string[],
    departamentos: (token.departamentos ?? []) as readonly SessionDepartment[],
    modoUso: token.modoUso as ModoUso | undefined,
    selectedDepartmentId: token.selectedDepartmentId as string | null | undefined,
  };
}

export async function refreshProfile(token: JWT): Promise<JWT> {
  const checked = { ...token, profileCheckedAt: Date.now() };
  try {
    const { role, permissoes, permissoesDaEmpresa, modulos, departamentos, modoUso } =
      await apiClient.get<MeResponseDto>('/auth/me', {
        token: token.accessToken as string,
        signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
      });
    return selectDepartment({
      ...checked, role, permissoes, permissoesDaEmpresa, modulos, departamentos, modoUso,
    });
  } catch {
    // Sem resposta da API, ou fora do prazo, fica o perfil que já havia.
    return selectDepartment(checked);
  }
}
