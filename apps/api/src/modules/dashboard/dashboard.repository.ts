import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  NIVEL_ACESSO,
  Arquivo,
  Department,
  DESTINACAO_FINAL,
  EVENTO_INICIO,
  UNIDADE_PRAZO,
  Document,
  DOCUMENT_FASE,
  Dossie,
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

// Prazo da versão de Temporalidade como intervalo (ANOS = 12 meses), igual a `adicionarPrazo`
// do módulo de ciclo de vida. Requer o alias `temporalidade` e o bind `:anos`.
const PRAZO_SQL = (coluna: 'prazo_corrente' | 'prazo_intermediario'): string =>
  `make_interval(months => temporalidade.${coluna} * (CASE WHEN temporalidade.unidade = :anos THEN 12 ELSE 1 END))`;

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
    @InjectRepository(Arquivo)
    private readonly arquivoRepo: Repository<Arquivo>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Dossie)
    private readonly dossieRepo: Repository<Dossie>,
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

  // Arquivos visíveis com o mesmo escopo de ArquivosService.findAll: privilegiado vê todos;
  // os demais, os Arquivos do próprio departamento ou compartilhados com ele.
  async countArquivos(scope: AccessScope | null): Promise<number> {
    const qb = this.arquivoRepo.createQueryBuilder('arquivo');
    if (scope !== null) {
      qb.where(
        `(arquivo.departamento_id = ANY(:userDepartamentoIds)
          OR EXISTS (
            SELECT 1 FROM arquivo_departments ad
            WHERE ad.arquivo_id = arquivo.id AND ad.departamento_id = ANY(:userDepartamentoIds)
          ))`,
        { userDepartamentoIds: [...scope.userDepartamentoIds] },
      );
    }
    return qb.getCount();
  }

  // As três consultas abaixo são equivalentes a `calcularCicloDeVida` (módulo de ciclo de
  // vida, `../documents/ciclo-de-vida.ts`), feitas em SQL para não carregar os documentos
  // (e, como todas as contagens, fora da Lixeira).
  // Premissas iguais às do DocumentsService.toResponseDto: sempre a versão de Temporalidade
  // fixada no Documento; a contagem por DATA_DOCUMENTO parte de data_documento, e por
  // ENCERRAMENTO_DOSSIE do encerramento do Dossiê ou, com ele aberto, do seu Arquivo
  // (sem encerramento, ou documento avulso, ainda não começa).
  // O teste HTTP (test/integration/dashboard-kpis.integration.spec.ts) valida o contrato
  // contra o próprio módulo de ciclo de vida.

  // Itens da fila Classificar documentos, com o mesmo critério e escopo dela: Documentos
  // avulsos sem Classe (escopo de leitura) + Dossiês sem Classe (departamentos do usuário).
  // Documento dentro de Dossiê sem Classe conta pelo Dossiê.
  async countPendentesClassificacao(scope: AccessScope | null): Promise<number> {
    const documentos = this.documentsForaDaLixeira()
      .andWhere('document.dossie_id IS NULL')
      .andWhere('document.classe_id IS NULL');
    this.applyAccessScope(documentos, 'document', scope);
    const dossies = this.dossieRepo.createQueryBuilder('dossie').where('dossie.classe_id IS NULL');
    if (scope !== null) {
      dossies.andWhere('dossie.departamento_id = ANY(:userDepartamentoIds)', {
        userDepartamentoIds: [...scope.userDepartamentoIds],
      });
    }
    const [avulsos, semClasse] = await Promise.all([documentos.getCount(), dossies.getCount()]);
    return avulsos + semClasse;
  }

  // `aptoTransferencia`: na FASE_APTA_TRANSFERENCIA e com início da contagem + prazo
  // corrente (na unidade da versão) <= agora. Início nulo (NULL + intervalo) nunca conta.
  async countAptosTransferencia(scope: AccessScope | null): Promise<number> {
    const inicioCorrente = `(CASE WHEN temporalidade.evento_inicio = :dataDocumento
        THEN document.data_documento
        ELSE COALESCE(dossie.data_encerramento, dossie_arquivo.data_encerramento::date)
      END)`;
    // Alias em minúsculas: o TypeORM não reescreve `alias.coluna` seguido de `::date`, então
    // ele vai cru e o Postgres dobraria `dossieArquivo` para `dossiearquivo` (o JOIN usa
    // "dossieArquivo") → "missing FROM-clause entry".
    const qb = this.documentsForaDaLixeira()
      .innerJoin('document.temporalidade', 'temporalidade')
      .leftJoin('document.dossie', 'dossie')
      .leftJoin('dossie.arquivo', 'dossie_arquivo')
      .andWhere('document.fase = :fase', { fase: FASE_APTA_TRANSFERENCIA })
      .andWhere(`${inicioCorrente} + ${PRAZO_SQL('prazo_corrente')} <= NOW()`, {
        dataDocumento: EVENTO_INICIO.DATA_DOCUMENTO,
        anos: UNIDADE_PRAZO.ANOS,
      });
    this.applyAccessScope(qb, 'document', scope);
    return qb.getCount();
  }

  // `aguardandoDestinacao`: na Fase Intermediária e com fase_desde (data da transferência)
  // + prazo intermediário <= agora. Independe do evento de início.
  async countAguardandoDestinacao(scope: AccessScope | null): Promise<number> {
    const qb = this.documentsForaDaLixeira()
      .innerJoin('document.temporalidade', 'temporalidade')
      .andWhere('document.fase = :fase', { fase: DOCUMENT_FASE.INTERMEDIARIA })
      .andWhere(`document.fase_desde + ${PRAZO_SQL('prazo_intermediario')} <= NOW()`, {
        anos: UNIDADE_PRAZO.ANOS,
      });
    this.applyAccessScope(qb, 'document', scope);
    return qb.getCount();
  }

  // KPI "Vencidos" (RED): validade anterior a hoje; no próprio dia o documento ainda vale.
  async countVencidos(scope: AccessScope | null): Promise<number> {
    const qb = this.documentsForaDaLixeira().andWhere('document.validade < CURRENT_DATE');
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
