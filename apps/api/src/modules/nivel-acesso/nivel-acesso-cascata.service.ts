import { Injectable, NotFoundException } from '@nestjs/common';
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
import type { DepartamentoAdicionalDto } from '@ged/types';
import { adicionaisPorNome } from '../acesso/departamentos-adicionais';
import { ehMenosRestrito } from './nivel-acesso';

export interface AlteracaoNivelAcesso {
  readonly entidade: 'Dossie' | 'Document';
  readonly entidadeId: string;
  readonly nivelAnterior: NivelAcesso;
  readonly nivelNovo: NivelAcesso;
  // Os departamentos adicionais que o documento deixou de ter, ao subir para Sigiloso.
  readonly adicionaisRetirados?: readonly DepartamentoAdicionalDto[];
}

/**
 * Aplica o Nível de acesso a um contêiner (Arquivo ou Dossiê) e o propaga para baixo, na
 * mesma transação: os itens contidos abaixo do novo nível sobem até ele; os que já estão
 * no nível ou acima não mudam. Rebaixar o contêiner, portanto, nunca altera os filhos.
 * Devolve cada item alterado em cascata, para a auditoria.
 *
 * Vale para o contêiner inteiro, inclusive para os documentos que a pessoa não vê. Quem chama já
 * conferiu "Gerenciar Nível de acesso" no departamento do contêiner.
 */
@Injectable()
export class NivelAcessoCascataService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // O contêiner é relido na transação, com trava, para a cascata não correr com outra escrita.
  // Com `nesta`, tudo acontece na transação dela.
  async aplicarAoArquivo(
    arquivoId: string,
    nivel: NivelAcesso,
    nesta: Pick<EntityManager, 'transaction'> = this.dataSource,
  ): Promise<AlteracaoNivelAcesso[]> {
    return nesta.transaction(async (manager) => {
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
    nesta: Pick<EntityManager, 'transaction'> = this.dataSource,
  ): Promise<AlteracaoNivelAcesso[]> {
    return nesta.transaction(async (manager) => {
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
    if (nivel !== NIVEL_ACESSO.SIGILOSO) return alteracoes;
    const retirados = await this.ajustarLiberacoesParaSigiloso(manager, abaixo);
    return alteracoes.map((alteracao) => ({
      ...alteracao,
      adicionaisRetirados: adicionaisPorNome(
        retirados.filter(({ documentId }) => documentId === alteracao.entidadeId),
      ),
    }));
  }

  // Sigiloso abre por liberação individual (acesso-ao-documento.ts). Liberações por
  // departamento deixam de valer; para o documento não ficar órfão, quem o protocolou
  // recebe a liberação — mesma regra do upload, que sempre inclui o autor. Devolve as retiradas.
  private async ajustarLiberacoesParaSigiloso(
    manager: EntityManager,
    documentos: readonly Document[],
  ): Promise<readonly DocumentAccessDepartment[]> {
    const ids = documentos.map((d) => d.id);
    const retirados = await manager.find(DocumentAccessDepartment, {
      where: { documentId: In(ids) },
      relations: { departamento: true },
    });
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
    return retirados;
  }
}
