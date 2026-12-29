import { ROLE } from '@ged/database';
import type { Role } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { UserDepartmentsService } from '../user-departments/user-departments.service';

/*
 * Escopo do modelo antigo, só para os Arquivos, até passarem à decisão de acesso (#89). O que se pode num
 * Documento se decide só em `../acesso/acesso-ao-documento.ts`.
 */

// Papéis que alcançam Arquivos de qualquer departamento.
export const PRIVILEGED_ROLES: readonly Role[] = [ROLE.SUPER_ADMIN, ROLE.ADMIN];

export interface AccessScope {
  readonly userId: string;
  readonly userDepartamentoIds: readonly string[];
}

// Retorna null para papéis privilegiados (qualquer departamento). Caso contrário, o id do usuário e
// os departamentos aos quais está vinculado, podendo ser vazia.
export async function resolveAccessScope(
  user: JwtPayload,
  userDepartmentsService: UserDepartmentsService,
): Promise<AccessScope | null> {
  if (PRIVILEGED_ROLES.includes(user.role)) {
    return null;
  }
  const departments = await userDepartmentsService.findByUserId(user.sub);
  return { userId: user.sub, userDepartamentoIds: departments.map((d) => d.departamentoId) };
}
