import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { In } from 'typeorm';
import { NIVEL_ACESSO, DocumentAccessDepartment, DocumentAccessUser } from '@ged/database';
import type { NivelAcesso } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { USER_PERMISSIONS_SERVICE, type IPermissionChecker } from '../../../common/guards/permissions.guard';
import { canManageConfidentiality } from '../authorization/can-manage-confidentiality';

export interface ApplyConfidentialityInput {
  readonly documentId: string;
  readonly requestedNivelAcesso: NivelAcesso | undefined;
  readonly requestedAccessDepartamentoIds: string[] | undefined;
  readonly requestedAccessUserIds: string[] | undefined;
  readonly actingUser: JwtPayload;
}

export interface ApplyConfidentialityResult {
  readonly nivelAcesso: NivelAcesso;
}

@Injectable()
export class ApplyDocumentConfidentialityUseCase {
  constructor(
    @Inject(USER_PERMISSIONS_SERVICE) private readonly permissionChecker: IPermissionChecker,
  ) {}

  async execute(
    input: ApplyConfidentialityInput,
    manager: EntityManager,
  ): Promise<ApplyConfidentialityResult> {
    const requestsManagement =
      (input.requestedNivelAcesso !== undefined &&
        input.requestedNivelAcesso !== NIVEL_ACESSO.RESTRITO) ||
      (input.requestedAccessDepartamentoIds?.length ?? 0) > 0 ||
      (input.requestedAccessUserIds?.length ?? 0) > 0;

    // Denial never mutates state — it always throws before touching the grant tables.
    // This matters most on update: silently forcing an already-SIGILOSO/RESTRITO-with-
    // grants document back to bare RESTRITO as a side effect of an unauthorized request
    // would destroy real access-control state. Only the "nothing beyond the default was
    // requested" path (requestsManagement === false) skips the permission check entirely —
    // that's the safe, no-op-equivalent default, not a denial.
    if (requestsManagement) {
      const allowed = await canManageConfidentiality(input.actingUser, this.permissionChecker);
      if (!allowed) {
        throw new ForbiddenException(
          'Você não tem permissão para gerenciar o nível de acesso deste documento',
        );
      }
    }

    const nivelAcesso: NivelAcesso =
      input.requestedNivelAcesso ?? NIVEL_ACESSO.RESTRITO;

    if (nivelAcesso === NIVEL_ACESSO.SIGILOSO) {
      const requestedUserIds = input.requestedAccessUserIds ?? [];
      if (requestedUserIds.length === 0) {
        throw new BadRequestException(
          'Documentos sigilosos exigem ao menos um usuário com acesso',
        );
      }
      const accessUserIds = requestedUserIds.includes(input.actingUser.sub)
        ? requestedUserIds
        : [...requestedUserIds, input.actingUser.sub];

      await this.syncDepartmentGrants(manager, input.documentId, []);
      await this.syncUserGrants(manager, input.documentId, accessUserIds);
      return { nivelAcesso };
    }

    if (nivelAcesso === NIVEL_ACESSO.RESTRITO) {
      const accessDepartamentoIds = input.requestedAccessDepartamentoIds ?? [];
      await this.syncDepartmentGrants(manager, input.documentId, accessDepartamentoIds);
      await this.syncUserGrants(manager, input.documentId, []);
      return { nivelAcesso };
    }

    // PUBLICO — nenhuma liberação por departamento/usuário faz sentido.
    await this.syncDepartmentGrants(manager, input.documentId, []);
    await this.syncUserGrants(manager, input.documentId, []);
    return { nivelAcesso };
  }

  private async syncDepartmentGrants(
    manager: EntityManager,
    documentId: string,
    departamentoIds: string[],
  ): Promise<void> {
    const current = await manager.find(DocumentAccessDepartment, { where: { documentId } });
    const currentIds = current.map((row) => row.departamentoId);

    // Full clear (e.g. moving away from RESTRITO to PUBLICO/SIGILOSO): wipe every
    // grant row for the document in one shot rather than diffing id-by-id.
    if (departamentoIds.length === 0) {
      if (currentIds.length > 0) {
        await manager.delete(DocumentAccessDepartment, { documentId });
      }
      return;
    }

    const toRemove = currentIds.filter((id) => !departamentoIds.includes(id));
    const toAdd = departamentoIds.filter((id) => !currentIds.includes(id));

    if (toRemove.length > 0) {
      await manager.delete(DocumentAccessDepartment, { documentId, departamentoId: In(toRemove) });
    }
    if (toAdd.length > 0) {
      const rows = toAdd.map((departamentoId) =>
        manager.create(DocumentAccessDepartment, { documentId, departamentoId }),
      );
      await manager.save(DocumentAccessDepartment, rows);
    }
  }

  private async syncUserGrants(
    manager: EntityManager,
    documentId: string,
    usuarioIds: string[],
  ): Promise<void> {
    const current = await manager.find(DocumentAccessUser, { where: { documentId } });
    const currentIds = current.map((row) => row.usuarioId);

    // Full clear (e.g. moving away from SIGILOSO): wipe every grant row for the
    // document in one shot rather than diffing id-by-id.
    if (usuarioIds.length === 0) {
      if (currentIds.length > 0) {
        await manager.delete(DocumentAccessUser, { documentId });
      }
      return;
    }

    const toRemove = currentIds.filter((id) => !usuarioIds.includes(id));
    const toAdd = usuarioIds.filter((id) => !currentIds.includes(id));

    if (toRemove.length > 0) {
      await manager.delete(DocumentAccessUser, { documentId, usuarioId: In(toRemove) });
    }
    if (toAdd.length > 0) {
      const rows = toAdd.map((usuarioId) => manager.create(DocumentAccessUser, { documentId, usuarioId }));
      await manager.save(DocumentAccessUser, rows);
    }
  }
}
