import type { JWT } from 'next-auth/jwt';
import type { MeResponseDto } from '@ged/types';
import { findActiveDepartment, resolveSelection } from './active-department';
import type { DepartmentSelection } from './active-department';
import { apiClient } from './api-client';

/**
 * Perfil guardado no token da sessão: permissões, módulos, departamentos e Modo de uso, como em
 * `GET /auth/me`. É relido de tempos em tempos para que ninguém continue num departamento
 * inativado ou do qual foi desvinculado.
 */
const PROFILE_MAX_AGE_MS = 60_000;

/** A releitura acontece dentro da navegação: uma API que não responde não pode segurá-la. */
const PROFILE_TIMEOUT_MS = 3_000;

export function isProfileStale(token: JWT): boolean {
  const checkedAt = token.profileCheckedAt;
  return typeof checkedAt !== 'number' || Date.now() - checkedAt >= PROFILE_MAX_AGE_MS;
}

/** Aplica a troca pedida, se o usuário tem o departamento, e descarta escolha sem acesso. */
export function selectDepartment(token: JWT, requestedId?: unknown): JWT {
  // `viewMode` é das sessões antigas: a visão sem departamento não existe mais.
  const { viewMode: _viewMode, ...rest } = token;
  const current = rest as JWT & DepartmentSelection;
  const requested =
    typeof requestedId === 'string'
      ? findActiveDepartment({ ...current, selectedDepartmentId: requestedId })
      : null;
  return { ...current, selectedDepartmentId: requested?.id ?? resolveSelection(current) };
}

export async function refreshProfile(token: JWT): Promise<JWT> {
  const checked = { ...token, profileCheckedAt: Date.now() };
  try {
    const { permissoes, modulos, departamentos, modoUso } = await apiClient.get<MeResponseDto>(
      '/auth/me',
      {
        token: token.accessToken as string,
        signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
      },
    );
    return selectDepartment({ ...checked, permissoes, modulos, departamentos, modoUso });
  } catch {
    // Sem resposta da API, ou fora do prazo, fica o perfil que já havia.
    return selectDepartment(checked);
  }
}
