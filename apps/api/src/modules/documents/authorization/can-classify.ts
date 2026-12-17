import { ForbiddenException } from '@nestjs/common';
import { ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { PermissionChecker } from './can-manage-confidentiality';

// Classificar = atribuir ou trocar a Classe de um Documento avulso ou de um Dossiê já
// existente. Mesma permissão da fila Classificar documentos; ADMIN e SUPER_ADMIN passam.
export const DOCUMENTS_CLASSIFY_PERMISSION = 'DOCUMENTS_CLASSIFY';

export async function canClassify(
  user: JwtPayload,
  permissionChecker: PermissionChecker,
): Promise<boolean> {
  if (user.role === ROLE.ADMIN || user.role === ROLE.SUPER_ADMIN) {
    return true;
  }
  return permissionChecker.hasPermission(user.sub, DOCUMENTS_CLASSIFY_PERMISSION);
}

export async function assertPodeClassificar(
  user: JwtPayload,
  permissionChecker: PermissionChecker,
): Promise<void> {
  if (!(await canClassify(user, permissionChecker))) {
    throw new ForbiddenException('Você não tem permissão para classificar documentos');
  }
}
