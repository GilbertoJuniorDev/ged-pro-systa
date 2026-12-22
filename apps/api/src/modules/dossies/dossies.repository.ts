import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { Document, DOCUMENT_FASE, DOSSIE_STATUS, Dossie } from '@ged/database';
import { accessScopeSqlFragment } from '../documents/access-scope';
import type {
  IDossieRepository,
  DossieQueryFilter,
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

  async findAll(filter: DossieQueryFilter): Promise<PaginatedDossies> {
    const page = filter.page ?? 1;
    const limit = Math.min(filter.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('dossie')
      .orderBy('dossie.nome', 'ASC')
      .addOrderBy('dossie.id', 'ASC')
      .skip(skip)
      .take(limit);
    if (filter.allowedDepartamentoIds) {
      // O nome do Arquivo só sai para quem pode abri-lo (mesma regra de ArquivosRepository).
      qb.leftJoinAndSelect(
        'dossie.arquivo',
        'arquivo',
        `(arquivo.departamento_id = ANY(:departamentosDoArquivo)
          OR EXISTS (
            SELECT 1 FROM arquivo_departments ad
            WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = ANY(:departamentosDoArquivo)
          ))`,
        { departamentosDoArquivo: [...filter.allowedDepartamentoIds] },
      );
    } else {
      qb.leftJoinAndSelect('dossie.arquivo', 'arquivo');
    }
    this.aplicarFiltro(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: DossieQueryFilter): Promise<number> {
    const qb = this.repo.createQueryBuilder('dossie');
    this.aplicarFiltro(qb, filter);
    return qb.getCount();
  }

  // Único predicado da lista, do total e dos indicadores: filtro novo entra aqui e vale nos três.
  private aplicarFiltro(qb: SelectQueryBuilder<Dossie>, filter: DossieQueryFilter): void {
    if (filter.departamentoId) {
      qb.andWhere('dossie.departamento_id = :departamentoId', {
        departamentoId: filter.departamentoId,
      });
    } else if (filter.allowedDepartamentoIds) {
      qb.andWhere('dossie.departamento_id = ANY(:allowedDepartamentoIds)', {
        allowedDepartamentoIds: [...filter.allowedDepartamentoIds],
      });
    }
    if (filter.arquivoId !== undefined) {
      qb.andWhere('dossie.arquivo_id = :arquivoId', { arquivoId: filter.arquivoId });
    }
    if (filter.status) {
      qb.andWhere('dossie.status = :status', { status: filter.status });
    }
    if (filter.classeId) {
      qb.andWhere('dossie.classe_id = :classeId', { classeId: filter.classeId });
    }
    if (filter.semClasse) {
      qb.andWhere('dossie.classe_id IS NULL');
    }
    if (filter.comClasse) {
      qb.andWhere('dossie.classe_id IS NOT NULL');
    }
    if (filter.semArquivo) {
      qb.andWhere('dossie.arquivo_id IS NULL');
    }
    if (filter.search) {
      qb.andWhere('(dossie.nome ILIKE :search OR dossie.descricao ILIKE :search)', {
        search: `%${filter.search}%`,
      });
    }
  }

  findById(id: string): Promise<Dossie | null> {
    return this.repo.findOne({ where: { id } });
  }

  async create(data: CreateDossieData): Promise<Dossie> {
    const dossie = this.repo.create(data);
    return this.repo.save(dossie);
  }

  async update(id: string, data: UpdateDossieData): Promise<Dossie> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id } });
  }

  async delete(id: string): Promise<void> {
    await this.repo.manager.transaction(async (manager) => {
      // A FK solta o documento (SET NULL); a Temporalidade vinha do Dossiê e sai junto.
      await manager.update(Document, { dossieId: id }, { classeId: null, temporalidadeId: null });
      await manager.delete(Dossie, id);
    });
  }

  async reclassificar(
    id: string,
    classeId: string,
    temporalidadeId: string | null,
  ): Promise<void> {
    await this.repo.manager.transaction(async (manager) => {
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
    accessScope: { readonly userId: string; readonly userDepartamentoIds: readonly string[] } | null,
  ): Promise<Map<string, number>> {
    if (dossieIds.length === 0) {
      return new Map();
    }
    const qb = this.documentRepo
      .createQueryBuilder('document')
      .select('document.dossie_id', 'dossieId')
      .addSelect('COUNT(*)', 'count')
      .where('document.dossie_id = ANY(:dossieIds)', { dossieIds: [...dossieIds] })
      .andWhere('document.excluido_em IS NULL')
      .groupBy('document.dossie_id');

    if (accessScope) {
      const { userId, userDepartamentoIds } = accessScope;
      qb.andWhere(accessScopeSqlFragment('document'), { userDepartamentoIds, userId });
    }

    const rows = await qb.getRawMany<{ dossieId: string; count: string }>();
    return new Map(rows.map((row) => [row.dossieId, Number(row.count)]));
  }
}
