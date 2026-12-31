import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { In } from 'typeorm';
import { NIVEL_ACESSO, DocumentAccessDepartment, DocumentAccessUser } from '@ged/database';
import type { NivelAcesso } from '@ged/database';
import type { DepartamentoAdicionalInput, JwtPayload } from '@ged/types';
import { lerAcesso } from '../../acesso/acesso';
import { podeNoDocumento } from '../../acesso/acesso-ao-documento';
import { exigirDestinos } from '../../acesso/departamento-de-destino';
import { adicionaisPedidos, queEntram } from '../../acesso/departamentos-adicionais';

export interface ApplyConfidentialityInput {
  readonly documentId: string;
  /** O dono, com que o Documento fica: não pode ser também adicional. */
  readonly departamentoId: string | null;
  /** Nulo: o Documento está sendo protocolado agora. */
  readonly nivelAtual: NivelAcesso | null;
  readonly requestedNivelAcesso: NivelAcesso | undefined;
  readonly requestedAdicionais: readonly DepartamentoAdicionalInput[] | undefined;
  readonly requestedAccessUserIds: string[] | undefined;
  readonly actingUser: JwtPayload;
}

export interface ApplyConfidentialityResult {
  readonly nivelAcesso: NivelAcesso;
}

/**
 * Grava o Nível de acesso e as liberações. Quem chama já conferiu que a pessoa pode gerenciá-los.
 * Só o Restrito tem departamentos adicionais, e só o Sigiloso, pessoas liberadas. No mesmo nível, o que não
 * é enviado fica como está; ao mudar de nível, valem só as liberações enviadas.
 */
@Injectable()
export class ApplyDocumentConfidentialityUseCase {
  async execute(
    input: ApplyConfidentialityInput,
    manager: EntityManager,
  ): Promise<ApplyConfidentialityResult> {
    const nivelAcesso = input.requestedNivelAcesso ?? input.nivelAtual ?? NIVEL_ACESSO.RESTRITO;
    const mudaDeNivel = nivelAcesso !== input.nivelAtual;

    if (mudaDeNivel || input.requestedAdicionais !== undefined) {
      const adicionais = nivelAcesso === NIVEL_ACESSO.RESTRITO ? (input.requestedAdicionais ?? []) : [];
      await this.syncDepartmentGrants(manager, input.documentId, input.departamentoId, adicionais);
    }
    if (mudaDeNivel || input.requestedAccessUserIds !== undefined) {
      const usuarioIds = nivelAcesso === NIVEL_ACESSO.SIGILOSO ? await this.pessoasDoSigiloso(manager, input, mudaDeNivel) : [];
      await this.syncUserGrants(manager, input.documentId, usuarioIds);
    }
    return { nivelAcesso };
  }

  /**
   * As pessoas pedidas e, para não perder o Documento de vista, quem o salva: só se nada mais o abre para
   * ela, ou se já estava liberada. Quem abre os Sigilosos pelo perfil não ganha uma liberação que ficaria
   * valendo depois dele.
   */
  private async pessoasDoSigiloso(
    manager: EntityManager,
    { documentId, departamentoId, requestedAccessUserIds, actingUser }: ApplyConfidentialityInput,
    mudaDeNivel: boolean,
  ): Promise<string[]> {
    const usuarioId = actingUser.sub;
    const pedidas = requestedAccessUserIds ?? [];
    const abrePeloPerfil = await abreSigilosoPeloPerfil(manager, usuarioId, departamentoId);
    if (pedidas.length === 0 && !abrePeloPerfil) {
      throw new BadRequestException('Documentos sigilosos exigem ao menos um usuário com acesso');
    }
    const entra =
      !abrePeloPerfil ||
      (!mudaDeNivel && (await manager.existsBy(DocumentAccessUser, { documentId, usuarioId })));
    return [...pedidas.filter((id) => id !== usuarioId), ...(entra ? [usuarioId] : [])];
  }

  /**
   * Um Sigiloso que só muda de departamento mantém as liberações. Se não tem nenhuma e quem o muda não o abre no
   * destino, essa pessoa fica liberada: senão, talvez ninguém mais o abrisse.
   */
  async aoMudarDeDepartamento(
    { documentId, departamentoId, actingUser }: Pick<ApplyConfidentialityInput, 'documentId' | 'departamentoId' | 'actingUser'>,
    manager: EntityManager,
  ): Promise<void> {
    if (await manager.existsBy(DocumentAccessUser, { documentId })) return;
    if (await abreSigilosoPeloPerfil(manager, actingUser.sub, departamentoId)) return;
    await this.syncUserGrants(manager, documentId, [actingUser.sub]);
  }

  private async syncDepartmentGrants(
    manager: EntityManager,
    documentId: string,
    dono: string | null,
    pedidos: readonly DepartamentoAdicionalInput[],
  ): Promise<void> {
    const atuais = await manager.find(DocumentAccessDepartment, { where: { documentId } });
    const adicionais = adicionaisPedidos(pedidos, dono, atuais);
    await exigirDestinos(manager, queEntram(adicionais, atuais));

    const saem = atuais.flatMap(({ departamentoId }) =>
      adicionais.some((adicional) => adicional.departamentoId === departamentoId) ? [] : [departamentoId],
    );
    if (saem.length > 0) {
      await manager.delete(DocumentAccessDepartment, { documentId, departamentoId: In(saem) });
    }

    const novos: DocumentAccessDepartment[] = [];
    for (const { departamentoId, tipo } of adicionais) {
      const atual = atuais.find((adicional) => adicional.departamentoId === departamentoId);
      if (atual === undefined) {
        novos.push(manager.create(DocumentAccessDepartment, { documentId, departamentoId, tipo }));
      } else if (atual.tipo !== tipo) {
        await manager.update(DocumentAccessDepartment, { documentId, departamentoId }, { tipo });
      }
    }
    if (novos.length > 0) {
      await manager.save(DocumentAccessDepartment, novos);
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

/** A pessoa abre os Sigilosos deste departamento sem ser liberada? */
async function abreSigilosoPeloPerfil(
  manager: EntityManager,
  usuarioId: string,
  departamentoId: string | null,
): Promise<boolean> {
  const acesso = await lerAcesso(manager, usuarioId);
  return (
    acesso !== null &&
    podeNoDocumento(acesso, 'VISUALIZAR', {
      nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      departamentoId,
      criadoPor: null,
      departamentosAdicionais: [],
      pessoasLiberadas: [],
      exclusaoPedidaPor: null,
    })
  );
}
