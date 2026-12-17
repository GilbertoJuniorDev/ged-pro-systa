import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  NIVEL_ACESSO,
  Department,
  DESTINACAO_FINAL,
  EVENTO_INICIO,
  UNIDADE_PRAZO,
  Document,
  DOCUMENT_FASE,
  User,
} from '@ged/database';
import type { NivelAcesso, DestinacaoFinal, DocumentFase } from '@ged/database';
import { accessScopeSqlFragment } from '../documents/access-scope';
import type { AccessScope } from '../documents/access-scope';
import { FASE_APTA_TRANSFERENCIA } from '../documents/ciclo-de-vida';
import type {
  DashboardNivelAcessoCounts,
  DashboardDepartamentoCountRow,
  DashboardDestinacaoFinalCounts,
  DashboardDocumentosPorMesRow,
  DashboardFaseCounts,
  IDashboardRepository,
} from './interfaces/dashboard-repository.interface';

interface FaseCountRow {
  readonly fase: DocumentFase;
  readonly total: string;
}

interface NivelAcessoCountRow {
  readonly nivelAcesso: NivelAcesso;
  readonly total: string;
}

interface DestinacaoFinalCountRow {
  readonly destinacaoFinal: DestinacaoFinal;
  readonly total: string;
}

interface CriadosPorMesRow {
  readonly mes: string;
  readonly total: string;
}

interface PorDepartamentoRow {
  readonly departamentoId: string;
  readonly departamentoNome: string;
  readonly totalDocumentos: string;
}

@Injectable()
export class DashboardRepository implements IDashboardRepository {
  constructor(
    @InjectRepository(Document)
    private readonly documentRepo: Repository<Document>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  // Toda contagem do Dashboard ignora documentos na Lixeira.
  private documentsForaDaLixeira(): SelectQueryBuilder<Document> {
    return this.documentRepo
      .createQueryBuilder('document')
      .where('document.excluido_em IS NULL');
  }

  // Aplica o mesmo fragmento de escopo usado por DocumentsRepository.findAll (ver
  // `../documents/access-scope.ts`). `scope: null` (papel privilegiado) não filtra nada.
  private applyAccessScope<T extends object>(
    qb: SelectQueryBuilder<T>,
    documentAlias: string,
    scope: AccessScope | null,
  ): void {
    if (scope === null) {
      return;
    }
    qb.andWhere(accessScopeSqlFragment(documentAlias), {
      userDepartamentoIds: scope.userDepartamentoIds,
      userId: scope.userId,
    });
  }

  async countTotal(scope: AccessScope | null): Promise<number> {
    const qb = this.documentsForaDaLixeira();
    this.applyAccessScope(qb, 'document', scope);
    return qb.getCount();
  }

  async countByFase(scope: AccessScope | null): Promise<DashboardFaseCounts> {
    const qb = this.documentsForaDaLixeira()
      .select('document.fase', 'fase')
      .addSelect('COUNT(*)', 'total')
      .groupBy('document.fase');
    this.applyAccessScope(qb, 'document', scope);

    const rows = await qb.getRawMany<FaseCountRow>();
    const totals: Record<DocumentFase, number> = {
      [DOCUMENT_FASE.CORRENTE]: 0,
      [DOCUMENT_FASE.INTERMEDIARIA]: 0,
      [DOCUMENT_FASE.PERMANENTE]: 0,
    };
    for (const row of rows) {
      totals[row.fase] = Number(row.total);
    }
    return {
      corrente: totals[DOCUMENT_FASE.CORRENTE],
      intermediaria: totals[DOCUMENT_FASE.INTERMEDIARIA],
      permanente: totals[DOCUMENT_FASE.PERMANENTE],
    };
  }

  async countByNivelAcesso(
    scope: AccessScope | null,
  ): Promise<DashboardNivelAcessoCounts> {
    const qb = this.documentsForaDaLixeira()
      .select('document.nivelAcesso', 'nivelAcesso')
      .addSelect('COUNT(*)', 'total')
      .groupBy('document.nivelAcesso');
    this.applyAccessScope(qb, 'document', scope);

    const rows = await qb.getRawMany<NivelAcessoCountRow>();
    const totals: Record<NivelAcesso, number> = {
      [NIVEL_ACESSO.PUBLICO]: 0,
      [NIVEL_ACESSO.RESTRITO]: 0,
      [NIVEL_ACESSO.SIGILOSO]: 0,
    };
    for (const row of rows) {
      totals[row.nivelAcesso] = Number(row.total);
    }
    return {
      publico: totals[NIVEL_ACESSO.PUBLICO],
      restrito: totals[NIVEL_ACESSO.RESTRITO],
      sigiloso: totals[NIVEL_ACESSO.SIGILOSO],
    };
  }

  async countByDestinacaoFinal(
    scope: AccessScope | null,
  ): Promise<DashboardDestinacaoFinalCounts> {
    const qb = this.documentsForaDaLixeira()
      // Destinação da versão de Temporalidade fixada no Documento.
      .innerJoin('document.temporalidade', 'temporalidade')
      .select('temporalidade.destinacao', 'destinacaoFinal')
      .addSelect('COUNT(*)', 'total')
      .groupBy('temporalidade.destinacao');
    this.applyAccessScope(qb, 'document', scope);

    const rows = await qb.getRawMany<DestinacaoFinalCountRow>();
    const totals: Record<DestinacaoFinal, number> = {
      [DESTINACAO_FINAL.GUARDA_PERMANENTE]: 0,
      [DESTINACAO_FINAL.ELIMINACAO]: 0,
    };
    for (const row of rows) {
      totals[row.destinacaoFinal] = Number(row.total);
    }
    return {
      guardaPermanente: totals[DESTINACAO_FINAL.GUARDA_PERMANENTE],
      eliminacao: totals[DESTINACAO_FINAL.ELIMINACAO],
    };
  }

  // Consulta equivalente a `calcularCicloDeVida(...).aptoTransferencia` (módulo de ciclo de
  // vida), feita em SQL para não carregar os documentos: com Temporalidade fixada (inner
  // join), na FASE_APTA_TRANSFERENCIA e com início da contagem + prazo corrente (na unidade
  // da versão) <= agora. Mesmas premissas do DocumentsService.toResponseDto: a contagem
  // por DATA_DOCUMENTO parte de data_documento, e por ENCERRAMENTO_DOSSIE ainda não começa
  // (o Dossiê não tem encerramento até o #42).
  async countElegiveisTransferencia(scope: AccessScope | null): Promise<number> {
    const qb = this.documentsForaDaLixeira()
      .innerJoin('document.temporalidade', 'temporalidade')
      .andWhere('document.fase = :fase', { fase: FASE_APTA_TRANSFERENCIA })
      .andWhere('temporalidade.evento_inicio = :eventoInicio', {
        eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
      })
      .andWhere(
        `document.data_documento + make_interval(months => temporalidade.prazo_corrente * (CASE WHEN temporalidade.unidade = :anos THEN 12 ELSE 1 END)) <= NOW()`,
        { anos: UNIDADE_PRAZO.ANOS },
      );
    this.applyAccessScope(qb, 'document', scope);
    return qb.getCount();
  }

  async sumArmazenamentoBytes(scope: AccessScope | null): Promise<number> {
    const qb = this.documentsForaDaLixeira()
      .select('COALESCE(SUM(document.arquivo_tamanho), 0)', 'total');
    this.applyAccessScope(qb, 'document', scope);

    const row = await qb.getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }

  async countCriadosPorMes(
    scope: AccessScope | null,
    since: Date,
  ): Promise<DashboardDocumentosPorMesRow[]> {
    const qb = this.documentsForaDaLixeira()
      .select("to_char(date_trunc('month', document.created_at), 'YYYY-MM')", 'mes')
      .addSelect('COUNT(*)', 'total')
      .andWhere('document.created_at >= :since', { since })
      .groupBy('1')
      .orderBy('1', 'ASC');
    this.applyAccessScope(qb, 'document', scope);

    const rows = await qb.getRawMany<CriadosPorMesRow>();
    return rows.map((row) => ({ mes: row.mes, total: Number(row.total) }));
  }

  async countPorDepartamento(): Promise<DashboardDepartamentoCountRow[]> {
    const rows = await this.documentsForaDaLixeira()
      .innerJoin('document.departamento', 'department')
      .select('department.id', 'departamentoId')
      .addSelect('department.nome', 'departamentoNome')
      .addSelect('COUNT(document.id)', 'totalDocumentos')
      .groupBy('department.id')
      .addGroupBy('department.nome')
      .getRawMany<PorDepartamentoRow>();

    return rows.map((row) => ({
      departamentoId: row.departamentoId,
      departamentoNome: row.departamentoNome,
      totalDocumentos: Number(row.totalDocumentos),
    }));
  }

  countUsuariosAtivos(): Promise<number> {
    return this.userRepo.count({ where: { isActive: true } });
  }

  countDepartamentos(): Promise<number> {
    return this.departmentRepo.count();
  }
}
