import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import {
  Arquivo,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  NIVEL_ACESSO,
} from '@ged/database';
import type { NivelAcesso } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import type { IPermissionChecker } from '../../common/guards/permissions.guard';
import { canManageConfidentiality } from '../documents/authorization/can-manage-confidentiality';
import { ehMenosRestrito } from './nivel-acesso';

export interface AlteracaoNivelAcesso {
  readonly entidade: 'Dossie' | 'Document';
  readonly entidadeId: string;
  readonly nivelAnterior: NivelAcesso;
  readonly nivelNovo: NivelAcesso;
}

/**
 * Aplica o Nível de acesso a um contêiner (Arquivo ou Dossiê) e o propaga para baixo, na
 * mesma transação: os itens contidos abaixo do novo nível sobem até ele; os que já estão
 * no nível ou acima não mudam. Rebaixar o contêiner, portanto, nunca altera os filhos.
 * Devolve cada item alterado em cascata, para a auditoria.
 *
 * Alterar o nível de um contêiner pode alterar o nível e as liberações de documentos, por
 * isso exige a mesma permissão de gerenciar o nível de acesso de documentos.
 */
@Injectable()
export class NivelAcessoCascataService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Inject(USER_PERMISSIONS_SERVICE)
    private readonly permissionChecker: IPermissionChecker,
  ) {}

  async assertPodeGerenciar(user: JwtPayload): Promise<void> {
    if (!(await canManageConfidentiality(user, this.permissionChecker))) {
      throw new ForbiddenException('Você não tem permissão para gerenciar o nível de acesso');
    }
  }

  // Quem chama já carregou o contêiner no escopo do usuário (findOne(id, user)); aqui ele é
  // relido na transação, com trava, para a cascata não correr com outra escrita.
  async aplicarAoArquivo(
    arquivoId: string,
    nivel: NivelAcesso,
    user: JwtPayload,
  ): Promise<AlteracaoNivelAcesso[]> {
    await this.assertPodeGerenciar(user);
    return this.dataSource.transaction(async (manager) => {
      const arquivo = await manager.findOne(Arquivo, {
        where: { id: arquivoId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!arquivo) throw new NotFoundException('Arquivo não encontrado');
      await manager.update(Arquivo, { id: arquivoId }, { nivelAcesso: nivel });
      const dossies = await manager.find(Dossie, { where: { arquivoId } });
      const alteracoesDossies = await this.elevarDossies(manager, dossies, nivel);
      const documentos =
        dossies.length > 0
          ? await manager.find(Document, { where: { dossieId: In(dossies.map((d) => d.id)) } })
          : [];
      const alteracoesDocumentos = await this.elevarDocumentos(manager, documentos, nivel);
      return [...alteracoesDossies, ...alteracoesDocumentos];
    });
  }

  async aplicarAoDossie(
    dossieId: string,
    nivel: NivelAcesso,
    user: JwtPayload,
  ): Promise<AlteracaoNivelAcesso[]> {
    await this.assertPodeGerenciar(user);
    return this.dataSource.transaction(async (manager) => {
      const dossie = await manager.findOne(Dossie, {
        where: { id: dossieId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!dossie) throw new NotFoundException('Dossiê não encontrado');
      await manager.update(Dossie, { id: dossieId }, { nivelAcesso: nivel });
      const documentos = await manager.find(Document, { where: { dossieId } });
      return this.elevarDocumentos(manager, documentos, nivel);
    });
  }

  private async elevarDossies(
    manager: EntityManager,
    dossies: readonly Dossie[],
    nivel: NivelAcesso,
  ): Promise<AlteracaoNivelAcesso[]> {
    const abaixo = dossies.filter((dossie) => ehMenosRestrito(dossie.nivelAcesso, nivel));
    if (abaixo.length === 0) return [];
    const alteracoes = abaixo.map((dossie): AlteracaoNivelAcesso => ({
      entidade: 'Dossie',
      entidadeId: dossie.id,
      nivelAnterior: dossie.nivelAcesso,
      nivelNovo: nivel,
    }));
    await manager.update(Dossie, { id: In(abaixo.map((d) => d.id)) }, { nivelAcesso: nivel });
    return alteracoes;
  }

  private async elevarDocumentos(
    manager: EntityManager,
    documentos: readonly Document[],
    nivel: NivelAcesso,
  ): Promise<AlteracaoNivelAcesso[]> {
    const abaixo = documentos.filter((documento) => ehMenosRestrito(documento.nivelAcesso, nivel));
    if (abaixo.length === 0) return [];
    const alteracoes = abaixo.map((documento): AlteracaoNivelAcesso => ({
      entidade: 'Document',
      entidadeId: documento.id,
      nivelAnterior: documento.nivelAcesso,
      nivelNovo: nivel,
    }));
    await manager.update(Document, { id: In(abaixo.map((d) => d.id)) }, { nivelAcesso: nivel });
    if (nivel === NIVEL_ACESSO.SIGILOSO) {
      await this.ajustarLiberacoesParaSigiloso(manager, abaixo);
    }
    return alteracoes;
  }

  // Sigiloso só é visível por liberação individual (access-scope.ts). Liberações por
  // departamento deixam de valer; para o documento não ficar órfão, quem o protocolou
  // recebe a liberação — mesma regra do upload, que sempre inclui o autor.
  private async ajustarLiberacoesParaSigiloso(
    manager: EntityManager,
    documentos: readonly Document[],
  ): Promise<void> {
    const ids = documentos.map((d) => d.id);
    await manager.delete(DocumentAccessDepartment, { documentId: In(ids) });
    const existentes = await manager.find(DocumentAccessUser, { where: { documentId: In(ids) } });
    const novas = documentos.flatMap((documento) => {
      const usuarioId = documento.criadoPor;
      if (usuarioId === null) return [];
      const jaLiberado = existentes.some(
        (grant) => grant.documentId === documento.id && grant.usuarioId === usuarioId,
      );
      return jaLiberado ? [] : [manager.create(DocumentAccessUser, { documentId: documento.id, usuarioId })];
    });
    if (novas.length > 0) {
      await manager.save(DocumentAccessUser, novas);
    }
  }
}
