import type { MeResponseDto } from '@ged/types';
import { apiClient } from './api-client';

/** Departamento do usuário com sigla, ícone e cor, que a sessão não guarda (ver `SessionDepartment`). */
export type DepartmentDetails = MeResponseDto['departamentos'][number];

/** Departamentos ativos a que o usuário tem acesso, como em `GET /auth/me`. */
export async function fetchDepartmentDetails(
  token: string | undefined,
  signal?: AbortSignal,
): Promise<readonly DepartmentDetails[]> {
  const { departamentos } = await apiClient.get<MeResponseDto>('/auth/me', { token, signal });
  return departamentos;
}
