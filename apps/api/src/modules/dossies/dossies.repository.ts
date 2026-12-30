import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import { Document, DOCUMENT_FASE, DOSSIE_STATUS, Dossie } from '@ged/database';
import type { Acesso } from '../acesso/acesso';
import { arquivosVisiveisSql } from '../acesso/acesso-ao-arquivo-e-dossie';
import { documentosVisiveisSql } from '../acesso/acesso-ao-documento';
import { exigirDestinos } from '../acesso/departamento-de-destino';
import { aplicarFiltroDeDossies } from './filtro-dossies';
import type {
  IDossieRepository,
  ConsultaDeDossies,
  PaginatedDossies,
  CreateDossieData,
  EncerramentoDossie,
  UpdateDossieData,
} from './interfaces/dossie-repository.interface';

@Injectable()
export class DossiesRepository implements IDossieRepository {
  constructor(
    @InjectRepository(Dossie)
    private readonly repo: Repository<Dossie>,
    @InjectRepository(Document)
    private readonly documentRepo: Repository<Document>,
  ) {}

  async findAll(filter: ConsultaDeDossies): Promise<PaginatedDossies> {
    const page = filter.page ?? 1;
    const limit = Math.min(filter.limit ?? 20, 100);
    const skip = (page - 1) * limit;
    const arquivoVisivel = arquivosVisiveisSql(filter.acesso);

    const qb = this.repo
      .createQueryBuilder('dossie')
      // O nome do Arquivo só sai para quem o vê.
      .leftJoinAndSelect('dossie.arquivo', 'arquivo', arquivoVisivel.sql, arquivoVisivel.parametros)
      .orderBy('dossie.nome', 'ASC')
      .addOrderBy('dossie.id', 'ASC')
      .skip(skip)
      .take(limit);
    aplicarFiltroDeDossies(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: ConsultaDeDossies): Promise<number> {
    const qb = this.repo.createQueryBuilder('dossie');
    aplicarFiltroDeDossies(qb, filter);
    return qb.getCount();
  }

  findById(id: string): Promise<Dossie | null> {
    return this.repo.findOne({ where: { id } });
  }

  async create(data: CreateDossieData): Promise<Dossie> {
    return this.repo.manager.transaction(async (manager) => {
      await exigirDestinos(manager, [data.departamentoId]);
      return manager.save(Dossie, manager.create(Dossie, data));
    });
  }

  async update(id: string, data: UpdateDossieData, manager: EntityManager = this.repo.manager): Promise<Dossie> {
    await manager.update(Dossie, id, data);
    return manager.findOneOrFail(Dossie, { where: { id } });
  }

  async delete(id: string, semClasseDesde: Date | null): Promise<void> {
    await this.repo.manager.transaction(async (manager) => {
      // A FK solta o documento (SET NULL); a Temporalidade vinha do Dossiê e sai junto.
      await manager.update(
        Document,
        { dossieId: id },
        { classeId: null, temporalidadeId: null, ...(semClasseDesde && { semClasseDesde }) },
      );
      await manager.delete(Dossie, id);
    });
  }

  async reclassificar(
    id: string,
    classeId: string,
    temporalidadeId: string | null,
    nesta: EntityManager = this.repo.manager,
  ): Promise<void> {
    await nesta.transaction(async (manager) => {
      await manager.update(Dossie, id, { classeId, temporalidadeId: null });
      // Documento em Dossiê não tem Classe própria; só a versão aplicada muda.
      await manager.update(Document, { dossieId: id }, { classeId: null, temporalidadeId });
    });
  }

  temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return this.documentRepo
      .createQueryBuilder('document')
      .where('document.dossie_id = :id', { id })
      .andWhere('document.fase <> :corrente', { corrente: DOCUMENT_FASE.CORRENTE })
      .getExists();
  }

  temDocumentoOculto(id: string, acesso: Acesso): Promise<boolean> {
    const { sql, parametros } = documentosVisiveisSql(acesso);
    return this.documentRepo
      .createQueryBuilder('document')
      .where('document.dossie_id = :id', { id })
      // Sem departamento, a condição pode dar nulo, que também é não ver.
      .andWhere(`(${sql}) IS NOT TRUE`, parametros)
      .getExists();
  }

  async encerrar(id: string, encerramento: EncerramentoDossie): Promise<Dossie> {
    const { dataEncerramento, temporalidadeId } = encerramento;
    await this.repo.manager.transaction(async (manager) => {
      await manager.update(Dossie, id, {
        status: DOSSIE_STATUS.ENCERRADO,
        dataEncerramento,
        temporalidadeId,
      });
      if (temporalidadeId !== null) {
        // Documento fora da Corrente mantém a versão: adotar a nova é ato explícito.
        await manager.update(
          Document,
          { dossieId: id, fase: DOCUMENT_FASE.CORRENTE },
          { temporalidadeId },
        );
      }
    });
    return this.repo.findOneOrFail({ where: { id } });
  }

  async reabrir(id: string): Promise<Dossie> {
    await this.repo.update(id, {
      status: DOSSIE_STATUS.ABERTO,
      dataEncerramento: null,
      temporalidadeId: null,
    });
    return this.repo.findOneOrFail({ where: { id } });
  }

  async countDocumentsByDossie(
    dossieIds: readonly string[],
    acesso: Acesso,
  ): Promise<Map<string, number>> {
    if (dossieIds.length === 0) {
      return new Map();
    }
    const { sql, parametros } = documentosVisiveisSql(acesso);
    const rows = await this.documentRepo
      .createQueryBuilder('document')
      .select('document.dossie_id', 'dossieId')
      .addSelect('COUNT(*)', 'count')
      .where('document.dossie_id = ANY(:dossieIds)', { dossieIds: [...dossieIds] })
      .andWhere('document.excluido_em IS NULL')
      .andWhere(sql, parametros)
      .groupBy('document.dossie_id')
      .getRawMany<{ dossieId: string; count: string }>();
    return new Map(rows.map((row) => [row.dossieId, Number(row.count)]));
  }
}
