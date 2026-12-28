import type { MeResponseDto } from '@ged/types';
import { apiClient } from './api-client';

/** Quem espera por ele é a abertura de uma tela: uma API que não responde não pode segurá-la. */
export const PERFIL_TIMEOUT_MS = 3_000;

/**
 * O perfil do usuário: o que a pessoa pode na empresa e em cada departamento, com a sigla, o ícone
 * e a cor de cada um. A sessão guarda só o que cabe no cookie (ver `session-profile.ts`).
 */
export function fetchPerfil(token: string | undefined, signal?: AbortSignal): Promise<MeResponseDto> {
  return apiClient.get<MeResponseDto>('/auth/me', { token, signal });
}
