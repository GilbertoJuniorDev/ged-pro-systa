import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  NIVEL_ACESSO,
  Arquivo,
  Classe,
  Department,
  DESTINACAO_FINAL,
  Document,
  DOCUMENT_FASE,
  Dossie,
  User,
} from '@ged/database';
import type { NivelAcesso, DestinacaoFinal, DocumentFase } from '@ged/database';
import { FILTRO_VALIDADE } from '@ged/types';
import { FUSO_DA_INSTANCIA } from '@ged/utils';
import { departamentosQueVe, type Acesso } from '../acesso/acesso';
import { aplicarFiltroDeArquivos } from '../arquivos/filtro-arquivos';
import {
  aguardandoDestinacaoSqlFragment,
  cicloDeVidaSqlParams,
} from '../documents/ciclo-de-vida-sql';
import { aplicarFiltroDeDocumentos } from '../documents/filtro-documentos';
import type { ConsultaDeDocumentos } from '../documents/interfaces/document-repository.interface';
import { aplicarFiltroDeDossies } from '../dossies/filtro-dossies';
import type {
  DashboardClasseCounts,
  DashboardNivelAcessoCounts,
  DashboardDepartamentoCountRow,
  DashboardDestinacaoFinalCounts,
  DashboardDocumentosPorMesRow,
  DashboardFaseCounts,
  DashboardFiltro,
  DashboardTipoDocumentalCounts,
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

interface ClasseCountRow {
  readonly classeId: string | null;
  readonly codigo: string;
  readonly nome: string;
  readonly total: string;
}

interface TipoDocumentalCountRow {
  readonly tipoDocumentalId: string | null;
  readonly nome: string;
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
    @InjectRepository(Arquivo)
    private readonly arquivoRepo: Repository<Arquivo>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Dossie)
    private readonly dossieRepo: Repository<Dossie>,
  ) {}

  // Os Documentos da lista correspondente: fora da Lixeira, no departamento e que a pessoa vê.
  private documentos(filtro: ConsultaDeDocumentos): SelectQueryBuilder<Document> {
    const qb = this.documentRepo
      .createQueryBuilder('document')
      .leftJoin('document.dossie', 'dossie');
    aplicarFiltroDeDocumentos(qb, filtro);
    return qb;
  }

  countTotal(filtro: DashboardFiltro): Promise<number> {
    return this.documentos(filtro).getCount();
  }

  async countByFase(filtro: DashboardFiltro): Promise<DashboardFaseCounts> {
    const qb = this.documentos(filtro)
      .select('document.fase', 'fase')
      .addSelect('COUNT(*)', 'total')
      .groupBy('document.fase');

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
    filtro: DashboardFiltro,
  ): Promise<DashboardNivelAcessoCounts> {
    const qb = this.documentos(filtro)
      .select('document.nivelAcesso', 'nivelAcesso')
      .addSelect('COUNT(*)', 'total')
      .groupBy('document.nivelAcesso');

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
    filtro: DashboardFiltro,
  ): Promise<DashboardDestinacaoFinalCounts> {
    const qb = this.documentos(filtro)
      // Destinação da versão de Temporalidade fixada no Documento.
      .innerJoin('document.temporalidade', 'temporalidade')
      .select('temporalidade.destinacao', 'destinacaoFinal')
      .addSelect('COUNT(*)', 'total')
      .groupBy('temporalidade.destinacao');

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

  async countByClasse(filtro: DashboardFiltro): Promise<DashboardClasseCounts> {
    const rows = await this.documentos(filtro)
      // A mesma Classe de DocumentsService.toResponseDto.
      .leftJoin(
        Classe,
        'classe',
        'classe.id = CASE WHEN document.dossie_id IS NULL THEN document.classe_id ELSE dossie.classe_id END',
      )
      .select('classe.id', 'classeId')
      .addSelect('classe.codigo', 'codigo')
      .addSelect('classe.nome', 'nome')
      .addSelect('COUNT(*)', 'total')
      .groupBy('classe.id')
      .orderBy('COUNT(*)', 'DESC')
      .addOrderBy('classe.codigo', 'ASC')
      .getRawMany<ClasseCountRow>();

    return {
      classes: rows.flatMap(({ classeId, codigo, nome, total }) =>
        classeId === null ? [] : [{ classeId, codigo, nome, total: Number(total) }],
      ),
      semClasse: Number(rows.find((row) => row.classeId === null)?.total ?? 0),
    };
  }

  async countByTipoDocumental(filtro: DashboardFiltro): Promise<DashboardTipoDocumentalCounts> {
    const rows = await this.documentos(filtro)
      .leftJoin('document.tipoDocumental', 'tipoDocumental')
      .select('tipoDocumental.id', 'tipoDocumentalId')
      .addSelect('tipoDocumental.nome', 'nome')
      .addSelect('COUNT(*)', 'total')
      .groupBy('tipoDocumental.id')
      .orderBy('COUNT(*)', 'DESC')
      .addOrderBy('tipoDocumental.nome', 'ASC')
      .getRawMany<TipoDocumentalCountRow>();

    return {
      tipos: rows.flatMap(({ tipoDocumentalId, nome, total }) =>
        tipoDocumentalId === null ? [] : [{ tipoDocumentalId, nome, total: Number(total) }],
      ),
      semTipo: Number(rows.find((row) => row.tipoDocumentalId === null)?.total ?? 0),
    };
  }

  countArquivos({ accessScope, departamentoId }: DashboardFiltro): Promise<number> {
    const qb = this.arquivoRepo.createQueryBuilder('arquivo');
    aplicarFiltroDeArquivos(qb, {
      departamentoId,
      allowedDepartamentoIds: accessScope?.userDepartamentoIds,
    });
    return qb.getCount();
  }

  // As duas listas da fila Classificar documentos: Documentos avulsos sem Classe, inclusive os sem
  // departamento, e Dossiês sem Classe. Documento em Dossiê sem Classe conta pelo Dossiê.
  async countPendentesClassificacao(filtro: DashboardFiltro): Promise<number> {
    const { acesso, departamentoId } = filtro;
    const dossies = this.dossieRepo.createQueryBuilder('dossie');
    aplicarFiltroDeDossies(dossies, {
      departamentoId,
      allowedDepartamentoIds: departamentosQueVe(acesso) ?? undefined,
      semClasse: true,
    });
    const [avulsos, semClasse] = await Promise.all([
      this.documentos({
        ...filtro,
        incluirSemDepartamento: true,
        semDossie: true,
        semClasse: true,
      }).getCount(),
      dossies.getCount(),
    ]);
    return avulsos + semClasse;
  }

  countAptosTransferencia(filtro: DashboardFiltro): Promise<number> {
    return this.documentos({ ...filtro, aptoTransferencia: true }).getCount();
  }

  countAguardandoDestinacao(filtro: DashboardFiltro): Promise<number> {
    return this.documentos(filtro)
      .andWhere(aguardandoDestinacaoSqlFragment(), cicloDeVidaSqlParams())
      .getCount();
  }

  countVencidos(filtro: DashboardFiltro): Promise<number> {
    return this.documentos({ ...filtro, validade: FILTRO_VALIDADE.VENCIDOS }).getCount();
  }

  async sumArmazenamentoBytes(filtro: DashboardFiltro): Promise<number> {
    const qb = this.documentos(filtro)
      .select('COALESCE(SUM(document.arquivo_tamanho), 0)', 'total');

    const row = await qb.getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }

  async sumArmazenamentoEmpresaBytes(): Promise<number> {
    const row = await this.documentRepo
      .createQueryBuilder('document')
      .select('COALESCE(SUM(document.arquivo_tamanho), 0)', 'total')
      .getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }

  async countCriadosPorMes(
    filtro: DashboardFiltro,
    desdeMes: string,
  ): Promise<DashboardDocumentosPorMesRow[]> {
    // `created_at` é `timestamp` sem fuso, gravado por now() no fuso da sessão do banco.
    const mes = `to_char(CAST(document.created_at AS timestamptz) AT TIME ZONE '${FUSO_DA_INSTANCIA}', 'YYYY-MM')`;
    const qb = this.documentos(filtro)
      .select(mes, 'mes')
      .addSelect('COUNT(*)', 'total')
      .andWhere(`${mes} >= :desdeMes`, { desdeMes })
      .groupBy('1')
      .orderBy('1', 'ASC');

    const rows = await qb.getRawMany<CriadosPorMesRow>();
    return rows.map((row) => ({ mes: row.mes, total: Number(row.total) }));
  }

  async countPorDepartamento(acesso: Acesso): Promise<DashboardDepartamentoCountRow[]> {
    const rows = await this.documentos({ acesso })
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
