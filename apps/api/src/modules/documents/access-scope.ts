import { ROLE } from '@ged/database';
import type { Role } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { DocumentoNoAcesso } from '../acesso/acesso-ao-documento';
import type { UserDepartmentsService } from '../user-departments/user-departments.service';

/*
 * Escopo de ESCRITA do modelo antigo, até as ações passarem à decisão de acesso (#87 a #89). Quem VÊ
 * e quem BAIXA um Documento se decide só em `../acesso/acesso-ao-documento.ts`.
 */

// Papéis que alteram itens de qualquer departamento.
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

// Mais estreito que ver: só o próprio departamento ou, sem departamento, o autor do Protocolo; e o
// Sigiloso só com liberação individual. Não basta sozinho: toda escrita exige também poder ver
// (`DocumentsService.alcanceDe`).
export function podeAlterarDocumento(
  document: Omit<DocumentoNoAcesso, 'departamentosAdicionais'>,
  scope: AccessScope | null,
): boolean {
  if (scope === null) return true;
  if (document.nivelAcesso === 'SIGILOSO' && !document.pessoasLiberadas.includes(scope.userId)) return false;
  if (document.departamentoId === null) return document.criadoPor === scope.userId;
  return scope.userDepartamentoIds.includes(document.departamentoId);
}

// Espelho em SQL de `podeAlterarDocumento`, com os binds :userDepartamentoIds e :userId.
export function escopoDeEscritaSqlFragment(documentAlias: string = 'document'): string {
  return `(
          (
            ${documentAlias}.departamento_id = ANY(:userDepartamentoIds)
            OR (${documentAlias}.departamento_id IS NULL AND ${documentAlias}.criado_por = :userId)
          )
          AND (
            ${documentAlias}.nivel_acesso <> 'SIGILOSO'
            OR EXISTS (
              SELECT 1 FROM document_access_users dau
              WHERE dau.document_id = ${documentAlias}.id AND dau.usuario_id = :userId
            )
          )
        )`;
}
