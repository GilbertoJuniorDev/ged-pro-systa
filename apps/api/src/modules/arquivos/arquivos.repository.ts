import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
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
import type { DepartamentoAdicionalDto } from '@ged/types';
import type { Acesso } from '../acesso/acesso';
import { dossiesVisiveisSql } from '../acesso/acesso-ao-arquivo-e-dossie';
import { documentosVisiveisSql } from '../acesso/acesso-ao-documento';
import { exigirDestinos } from '../acesso/departamento-de-destino';
import { adicionaisPorNome, queEntram, type AdicionalNoAcesso } from '../acesso/departamentos-adicionais';
import { aplicarFiltroDeArquivos } from './filtro-arquivos';
import type {
  IArquivoRepository,
  ConsultaDeArquivos,
  DossieDoArquivo,
  DossiesNoArquivo,
  EncerramentoArquivo,
  PaginatedArquivos,
  ResponsavelArquivo,
  UpdateArquivoData,
} from './interfaces/arquivo-repository.interface';

const RELACOES = { responsavel: true, departamento: true } as const;
const SEM_SUPER_ADMIN = '(:comSuperAdmin OR usuario.superAdmin = false)';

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

  async findAll(filter: ConsultaDeArquivos): Promise<PaginatedArquivos> {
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
    aplicarFiltroDeArquivos(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: ConsultaDeArquivos): Promise<number> {
    const qb = this.repo.createQueryBuilder('arquivo');
    aplicarFiltroDeArquivos(qb, filter);
    return qb.getCount();
  }

  findById(id: string): Promise<Arquivo | null> {
    return this.repo.findOne({ where: { id }, relations: RELACOES });
  }

  async findIdsEncerrados(ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.repo.find({
      where: { id: In([...ids]), status: ARQUIVO_STATUS.ENCERRADO },
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async update(id: string, data: UpdateArquivoData): Promise<Arquivo> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id }, relations: RELACOES });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  async findAdicionais(arquivoId: string): Promise<DepartamentoAdicionalDto[]> {
    return (await this.findAdicionaisByArquivos([arquivoId])).get(arquivoId) ?? [];
  }

  async findAdicionaisByArquivos(
    arquivoIds: readonly string[],
  ): Promise<Map<string, DepartamentoAdicionalDto[]>> {
    if (arquivoIds.length === 0) {
      return new Map();
    }
    const rows = await this.arquivoDepartmentRepo.find({
      where: { arquivoId: In([...arquivoIds]) },
      relations: { departamento: true },
    });
    return new Map(
      arquivoIds.map((id) => [id, adicionaisPorNome(rows.filter(({ arquivoId }) => arquivoId === id))]),
    );
  }

  async countDossiesByArquivo(
    arquivoIds: readonly string[],
    acesso: Acesso,
    departamentoId?: string,
  ): Promise<Map<string, DossiesNoArquivo>> {
    if (arquivoIds.length === 0) {
      return new Map();
    }
    const { sql, parametros } = dossiesVisiveisSql(acesso);
    const noDepartamento = departamentoId === undefined ? 'TRUE' : 'dossie.departamento_id = :departamentoId';
    const rows = await this.dossieRepo
      .createQueryBuilder('dossie')
      .select('dossie.arquivo_id', 'arquivoId')
      .addSelect(`COUNT(*) FILTER (WHERE ${sql} AND ${noDepartamento})`, 'visiveis')
      .setParameters({ ...parametros, departamentoId })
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

  temDocumentoOculto(arquivoId: string, acesso: Acesso): Promise<boolean> {
    const { sql, parametros } = documentosVisiveisSql(acesso);
    return this.documentRepo
      .createQueryBuilder('document')
      .innerJoin('document.dossie', 'dossie')
      .where('dossie.arquivo_id = :arquivoId', { arquivoId })
      // Sem departamento, a condição pode dar nulo, que também é não ver.
      .andWhere(`(${sql}) IS NOT TRUE`, parametros)
      .getExists();
  }

  // Quem tem perfil em um dos departamentos e quem acessa todos eles.
  private responsaveisQuery(departamentoIds: readonly string[] | null) {
    const qb = this.userRepo
      .createQueryBuilder('usuario')
      .select(['usuario.id', 'usuario.name'])
      .where('usuario.isActive = true');
    if (departamentoIds !== null) {
      qb.andWhere(
        `(
          EXISTS (
            SELECT 1 FROM user_departments ud
            WHERE ud.usuario_id = usuario.id AND ud.departamento_id = ANY(:departamentoIds)
          )
          OR EXISTS (
            SELECT 1 FROM perfis p
            WHERE p.id = usuario.perfil_empresa_id AND 'ACESSAR_TODOS_DEPARTAMENTOS' = ANY(p.permissoes)
          )
        )`,
        { departamentoIds: [...departamentoIds] },
      );
    }
    return qb;
  }

  async findResponsavel(
    id: string,
    departamentoIds: readonly string[] | null,
    comSuperAdmin: boolean,
  ): Promise<ResponsavelArquivo | null> {
    const user = await this.responsaveisQuery(departamentoIds)
      .andWhere(SEM_SUPER_ADMIN, { comSuperAdmin })
      .andWhere('usuario.id = :id', { id })
      .getOne();
    return user ? { id: user.id, nome: user.name } : null;
  }

  async findResponsaveisDisponiveis(
    departamentoIds: readonly string[] | null,
    comSuperAdmin: boolean,
  ): Promise<ResponsavelArquivo[]> {
    const users = await this.responsaveisQuery(departamentoIds)
      .andWhere(SEM_SUPER_ADMIN, { comSuperAdmin })
      .orderBy('usuario.name', 'ASC')
      .getMany();
    return users.map((user) => ({ id: user.id, nome: user.name }));
  }

  async syncAdicionais(arquivoId: string, adicionais: readonly AdicionalNoAcesso[]): Promise<void> {
    await this.arquivoDepartmentRepo.manager.transaction(async (manager) => {
      await exigirDestinos(manager, queEntram(adicionais, await manager.findBy(ArquivoDepartment, { arquivoId })));
      await manager.delete(ArquivoDepartment, { arquivoId });
      if (adicionais.length === 0) return;
      const rows = adicionais.map(({ departamentoId, tipo }) =>
        manager.create(ArquivoDepartment, { arquivoId, departamentoId, tipo }),
      );
      await manager.save(ArquivoDepartment, rows);
    });
  }
}
