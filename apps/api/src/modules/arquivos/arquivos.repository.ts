import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import {
  ARQUIVO_STATUS,
  Arquivo,
  ArquivoDepartment,
  Document,
  DOCUMENT_FASE,
  DOSSIE_STATUS,
  Dossie,
  User,
} from '@ged/database';
import type {
  IArquivoRepository,
  ArquivoQueryFilter,
  DossieDoArquivo,
  DossiesNoArquivo,
  EncerramentoArquivo,
  PaginatedArquivos,
  ResponsavelArquivo,
  UpdateArquivoData,
} from './interfaces/arquivo-repository.interface';

const RELACOES = { responsavel: true, departamento: true } as const;

@Injectable()
export class ArquivosRepository implements IArquivoRepository {
  constructor(
    @InjectRepository(Arquivo)
    private readonly repo: Repository<Arquivo>,
    @InjectRepository(ArquivoDepartment)
    private readonly arquivoDepartmentRepo: Repository<ArquivoDepartment>,
    @InjectRepository(Dossie)
    private readonly dossieRepo: Repository<Dossie>,
    @InjectRepository(Document)
    private readonly documentRepo: Repository<Document>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async findAll(filter: ArquivoQueryFilter): Promise<PaginatedArquivos> {
    const page = filter.page ?? 1;
    const limit = Math.min(filter.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('arquivo')
      .leftJoinAndSelect('arquivo.responsavel', 'responsavel')
      .leftJoinAndSelect('arquivo.departamento', 'departamento')
      .orderBy('arquivo.createdAt', 'DESC')
      .addOrderBy('arquivo.id', 'DESC')
      .skip(skip)
      .take(limit);
    this.aplicarFiltro(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: ArquivoQueryFilter): Promise<number> {
    const qb = this.repo.createQueryBuilder('arquivo');
    this.aplicarFiltro(qb, filter);
    return qb.getCount();
  }

  // Único predicado da lista, do total e dos indicadores: filtro novo entra aqui e vale nos três.
  private aplicarFiltro(qb: SelectQueryBuilder<Arquivo>, filter: ArquivoQueryFilter): void {
    if (filter.departamentoId) {
      qb.andWhere(
        `(arquivo.departamento_id = :departamentoId
          OR EXISTS (
            SELECT 1 FROM arquivo_departments ad
            WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = :departamentoId
          ))`,
        { departamentoId: filter.departamentoId },
      );
    }
    if (filter.status) {
      qb.andWhere('arquivo.status = :status', { status: filter.status });
    }
    if (filter.ano) {
      qb.andWhere('arquivo.ano = :ano', { ano: filter.ano });
    }
    if (filter.nivelAcesso) {
      qb.andWhere('arquivo.nivelAcesso IN (:...niveisAcesso)', { niveisAcesso: filter.nivelAcesso });
    }
    if (filter.search) {
      qb.andWhere('(arquivo.nome ILIKE :search OR arquivo.codigo ILIKE :search)', {
        search: `%${filter.search}%`,
      });
    }
    if (filter.enderecamentoIds) {
      qb.andWhere('arquivo.enderecamento_id = ANY(:enderecamentoIds)', {
        enderecamentoIds: [...filter.enderecamentoIds],
      });
    }
    if (filter.allowedDepartamentoIds) {
      qb.andWhere(
        `(arquivo.departamento_id = ANY(:allowedDepartamentoIds)
          OR EXISTS (
            SELECT 1 FROM arquivo_departments ad
            WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = ANY(:allowedDepartamentoIds)
          ))`,
        { allowedDepartamentoIds: [...filter.allowedDepartamentoIds] },
      );
    }
  }

  findById(id: string): Promise<Arquivo | null> {
    return this.repo.findOne({ where: { id }, relations: RELACOES });
  }

  async update(id: string, data: UpdateArquivoData): Promise<Arquivo> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id }, relations: RELACOES });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  async findDepartamentoIds(arquivoId: string): Promise<string[]> {
    const rows = await this.arquivoDepartmentRepo.find({ where: { arquivoId } });
    return rows.map((row) => row.departamentoId);
  }

  async findDepartamentoIdsByArquivos(
    arquivoIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    if (arquivoIds.length === 0) {
      return new Map();
    }
    const rows = await this.arquivoDepartmentRepo.find({
      where: { arquivoId: In([...arquivoIds]) },
    });
    const map = new Map<string, string[]>();
    for (const row of rows) {
      const list = map.get(row.arquivoId);
      if (list) {
        list.push(row.departamentoId);
      } else {
        map.set(row.arquivoId, [row.departamentoId]);
      }
    }
    return map;
  }

  async countDossiesByArquivo(
    arquivoIds: readonly string[],
    allowedDepartamentoIds: readonly string[] | null,
  ): Promise<Map<string, DossiesNoArquivo>> {
    if (arquivoIds.length === 0) {
      return new Map();
    }
    const rows = await this.dossieRepo
      .createQueryBuilder('dossie')
      .select('dossie.arquivo_id', 'arquivoId')
      .addSelect(
        'COUNT(*) FILTER (WHERE :todos OR dossie.departamento_id = ANY(:allowedDepartamentoIds))',
        'visiveis',
      )
      .setParameters({
        todos: allowedDepartamentoIds === null,
        allowedDepartamentoIds: [...(allowedDepartamentoIds ?? [])],
      })
      .where('dossie.arquivo_id = ANY(:arquivoIds)', { arquivoIds: [...arquivoIds] })
      .groupBy('dossie.arquivo_id')
      .getRawMany<{ arquivoId: string; visiveis: string }>();
    return new Map(rows.map((row) => [row.arquivoId, { visiveis: Number(row.visiveis), temDossies: true }]));
  }

  findDossiesAbertos(arquivoId: string): Promise<DossieDoArquivo[]> {
    return this.dossieRepo.find({
      select: { id: true, classeId: true },
      where: { arquivoId, status: DOSSIE_STATUS.ABERTO },
    });
  }

  async encerrar(id: string, encerramento: EncerramentoArquivo): Promise<Arquivo> {
    await this.repo.manager.transaction(async (manager) => {
      await manager.update(Arquivo, id, {
        status: ARQUIVO_STATUS.ENCERRADO,
        dataEncerramento: encerramento.dataEncerramento,
        encerradoPorId: encerramento.encerradoPorId,
      });
      for (const { dossieId, temporalidadeId } of encerramento.fixacoes) {
        // Documento fora da Corrente mantém a versão: adotar a nova é ato explícito.
        await manager.update(
          Document,
          { dossieId, fase: DOCUMENT_FASE.CORRENTE },
          { temporalidadeId },
        );
      }
    });
    return this.repo.findOneOrFail({ where: { id }, relations: RELACOES });
  }

  temDocumentoForaDaFaseCorrente(arquivoId: string): Promise<boolean> {
    return this.documentRepo
      .createQueryBuilder('document')
      .innerJoin('document.dossie', 'dossie')
      .where('dossie.arquivo_id = :arquivoId', { arquivoId })
      .andWhere('document.fase <> :corrente', { corrente: DOCUMENT_FASE.CORRENTE })
      .getExists();
  }

  private responsaveisQuery(departamentoIds: readonly string[] | null) {
    const qb = this.userRepo
      .createQueryBuilder('usuario')
      .select(['usuario.id', 'usuario.name'])
      .where('usuario.isActive = true');
    if (departamentoIds !== null) {
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM user_departments ud
          WHERE ud.usuario_id = usuario.id AND ud.departamento_id = ANY(:departamentoIds)
        )`,
        { departamentoIds: [...departamentoIds] },
      );
    }
    return qb;
  }

  async findResponsavel(
    id: string,
    departamentoIds: readonly string[] | null,
  ): Promise<ResponsavelArquivo | null> {
    const user = await this.responsaveisQuery(departamentoIds)
      .andWhere('usuario.id = :id', { id })
      .getOne();
    return user ? { id: user.id, nome: user.name } : null;
  }

  async findResponsaveisDisponiveis(
    departamentoIds: readonly string[] | null,
  ): Promise<ResponsavelArquivo[]> {
    const users = await this.responsaveisQuery(departamentoIds)
      .orderBy('usuario.name', 'ASC')
      .getMany();
    return users.map((user) => ({ id: user.id, nome: user.name }));
  }

  async syncDepartamentos(arquivoId: string, departamentoIds: readonly string[]): Promise<void> {
    await this.arquivoDepartmentRepo.manager.transaction(async (manager) => {
      await manager.delete(ArquivoDepartment, { arquivoId });
      if (departamentoIds.length === 0) return;
      const rows = departamentoIds.map((departamentoId) =>
        manager.create(ArquivoDepartment, { arquivoId, departamentoId }),
      );
      await manager.save(ArquivoDepartment, rows);
    });
  }
}
