import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  DESTINACAO_FINAL,
  DOCUMENT_FASE,
  EVENTO_INICIO,
  MODO_USO,
  NIVEL_ACESSO,
  UNIDADE_PRAZO,
  type DestinacaoFinal,
  type DocumentFase,
  type ModoUso,
  type NivelAcesso,
} from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { CompanyService } from '@/modules/company/company.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { DashboardController } from '@/modules/dashboard/dashboard.controller';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import {
  DASHBOARD_REPOSITORY,
  type DashboardDepartamentoCountRow,
  type DashboardDestinacaoFinalCounts,
  type DashboardDocumentosPorMesRow,
  type DashboardFaseCounts,
  type DashboardNivelAcessoCounts,
  type IDashboardRepository,
} from '@/modules/dashboard/interfaces/dashboard-repository.interface';
import type { AccessScope } from '@/modules/documents/access-scope';
import {
  calcularCicloDeVida,
  ESTADO_CICLO_DE_VIDA,
  type TemporalidadeAplicada,
} from '@/modules/documents/ciclo-de-vida';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

interface DocumentoFake {
  readonly fase: DocumentFase;
  readonly faseDesde: string;
  readonly dataDocumento: string;
  // Encerramento do Dossiê (ou do seu Arquivo); null = aberto ou avulso.
  readonly dataEncerramento: string | null;
  readonly validade: string | null;
  readonly nivelAcesso: NivelAcesso;
  readonly tamanho: number;
  readonly temporalidade: (TemporalidadeAplicada & { destinacao: DestinacaoFinal }) | null;
  // Dentro de Dossiê: sem Classe, conta pelo Dossiê na fila, não por si.
  readonly emDossie: boolean;
}

const TEMPORALIDADE_2_ANOS = {
  prazoCorrente: 2,
  prazoIntermediario: 3,
  unidade: UNIDADE_PRAZO.ANOS,
  eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
  destinacao: DESTINACAO_FINAL.ELIMINACAO,
};

const POR_ENCERRAMENTO = { ...TEMPORALIDADE_2_ANOS, eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE };

function documento(overrides: Partial<DocumentoFake> = {}): DocumentoFake {
  return {
    fase: DOCUMENT_FASE.CORRENTE,
    faseDesde: '2026-01-01',
    dataDocumento: '2026-01-01',
    dataEncerramento: null,
    validade: null,
    nivelAcesso: NIVEL_ACESSO.PUBLICO,
    tamanho: 100,
    temporalidade: TEMPORALIDADE_2_ANOS,
    emDossie: false,
    ...overrides,
  };
}

/**
 * Repositório do Dashboard em memória. As contagens do ciclo de vida são derivadas do
 * próprio módulo de ciclo de vida — a referência contra a qual as consultas SQL do
 * DashboardRepository foram escritas (ver os comentários de equivalência lá).
 */
class InMemoryDashboardRepository implements IDashboardRepository {
  documentos: DocumentoFake[] = [];
  arquivos = 0;
  dossiesSemClasse = 0;
  readonly agora: Date;

  constructor(agora: Date) {
    this.agora = agora;
  }

  private ciclo(doc: DocumentoFake) {
    return calcularCicloDeVida(doc, this.agora);
  }

  countTotal(_scope: AccessScope | null): Promise<number> {
    return Promise.resolve(this.documentos.length);
  }

  countArquivos(_scope: AccessScope | null): Promise<number> {
    return Promise.resolve(this.arquivos);
  }

  countByFase(_scope: AccessScope | null): Promise<DashboardFaseCounts> {
    const n = (fase: DocumentFase) => this.documentos.filter((d) => d.fase === fase).length;
    return Promise.resolve({
      corrente: n(DOCUMENT_FASE.CORRENTE),
      intermediaria: n(DOCUMENT_FASE.INTERMEDIARIA),
      permanente: n(DOCUMENT_FASE.PERMANENTE),
    });
  }

  countByNivelAcesso(_scope: AccessScope | null): Promise<DashboardNivelAcessoCounts> {
    const n = (nivel: NivelAcesso) => this.documentos.filter((d) => d.nivelAcesso === nivel).length;
    return Promise.resolve({
      publico: n(NIVEL_ACESSO.PUBLICO),
      restrito: n(NIVEL_ACESSO.RESTRITO),
      sigiloso: n(NIVEL_ACESSO.SIGILOSO),
    });
  }

  countByDestinacaoFinal(_scope: AccessScope | null): Promise<DashboardDestinacaoFinalCounts> {
    const n = (destinacao: DestinacaoFinal) =>
      this.documentos.filter((d) => d.temporalidade?.destinacao === destinacao).length;
    return Promise.resolve({
      guardaPermanente: n(DESTINACAO_FINAL.GUARDA_PERMANENTE),
      eliminacao: n(DESTINACAO_FINAL.ELIMINACAO),
    });
  }

  // Itens da fila Classificar documentos: Dossiês sem Classe + avulsos sem Classe.
  countPendentesClassificacao(_scope: AccessScope | null): Promise<number> {
    const avulsos = this.documentos.filter(
      (d) => !d.emDossie && this.ciclo(d).estado === ESTADO_CICLO_DE_VIDA.NA_FILA,
    ).length;
    return Promise.resolve(avulsos + this.dossiesSemClasse);
  }

  countAptosTransferencia(_scope: AccessScope | null): Promise<number> {
    return Promise.resolve(this.documentos.filter((d) => this.ciclo(d).aptoTransferencia).length);
  }

  countAguardandoDestinacao(_scope: AccessScope | null): Promise<number> {
    return Promise.resolve(
      this.documentos.filter((d) => this.ciclo(d).aguardandoDestinacao).length,
    );
  }

  countVencidos(_scope: AccessScope | null): Promise<number> {
    const hoje = this.agora.toISOString().slice(0, 10);
    return Promise.resolve(
      this.documentos.filter((d) => d.validade !== null && d.validade < hoje).length,
    );
  }

  sumArmazenamentoBytes(_scope: AccessScope | null): Promise<number> {
    return Promise.resolve(this.documentos.reduce((soma, d) => soma + d.tamanho, 0));
  }

  countCriadosPorMes(
    _scope: AccessScope | null,
    _since: Date,
  ): Promise<DashboardDocumentosPorMesRow[]> {
    return Promise.resolve([]);
  }

  countPorDepartamento(): Promise<DashboardDepartamentoCountRow[]> {
    return Promise.resolve([]);
  }

  countUsuariosAtivos(): Promise<number> {
    return Promise.resolve(0);
  }

  countDepartamentos(): Promise<number> {
    return Promise.resolve(0);
  }
}

describe('KPIs do Dashboard conforme o Modo de uso (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let repo: InMemoryDashboardRepository;
  let modoUso: ModoUso;

  function resumo(): request.Test {
    const token = jwtService.sign({ sub: 'u-1', email: 'u@ged.local', role: 'ADMIN' });
    return request(app.getHttpServer())
      .get('/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
  }

  beforeEach(async () => {
    repo = new InMemoryDashboardRepository(new Date('2030-06-15T12:00:00Z'));
    jest.useFakeTimers({ now: repo.agora, doNotFake: ['nextTick', 'setImmediate'] });
    modoUso = MODO_USO.GED;

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DashboardController],
      providers: [
        DashboardService,
        ModoUsoService,
        { provide: DASHBOARD_REPOSITORY, useValue: repo },
        {
          provide: CompanyService,
          useValue: {
            findSingletonOrNull: jest.fn(async () => ({ modoUso, modoAlteradoEm: null })),
          },
        },
        { provide: AuditLogsService, useValue: { log: jest.fn() } },
        { provide: UserDepartmentsService, useValue: { findByUserId: jest.fn(async () => []) } },
        JwtStrategy,
        Reflector,
        RolesGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await app.close();
  });

  describe('modo RED', () => {
    beforeEach(() => {
      modoUso = MODO_USO.RED;
    });

    it('should return Arquivos, Documentos, Armazenamento, Vencidos and Confidenciais', async () => {
      repo.arquivos = 3;
      repo.documentos = [
        documento({ validade: '2030-06-14', tamanho: 1000 }),
        documento({ validade: '2030-06-15', nivelAcesso: NIVEL_ACESSO.RESTRITO }),
        documento({ validade: null, nivelAcesso: NIVEL_ACESSO.SIGILOSO }),
        documento({ validade: '2031-01-01' }),
      ];

      const { body } = await resumo().expect(200);

      expect(body.success).toBe(true);
      expect(body.data).toMatchObject({
        modoUso: 'RED',
        totalArquivos: 3,
        totalDocumentos: 4,
        armazenamentoTotalBytes: 1300,
        // Vencido = validade anterior a hoje; no próprio dia ainda vale.
        documentosVencidos: 1,
        documentosConfidenciais: 2,
      });
    });

    it('should omit every Fase, prazo and Destinação KPI', async () => {
      repo.documentos = [documento()];

      const { body } = await resumo().expect(200);

      for (const campo of [
        'documentosPorFase',
        'documentosPorDestinacaoFinal',
        'itensPendentesClassificacao',
        'documentosAptosTransferencia',
        'documentosAguardandoDestinacao',
      ]) {
        expect(body.data).not.toHaveProperty(campo);
      }
    });
  });

  describe('modo GED', () => {
    it('should return Arquivos, Documentos, Armazenamento and the ciclo de vida KPIs', async () => {
      repo.arquivos = 2;
      // Fila Classificar documentos: 1 Dossiê sem Classe (com 1 documento) + 2 avulsos.
      repo.dossiesSemClasse = 1;
      repo.documentos = [
        documento({ temporalidade: null }),
        documento({ temporalidade: null }),
        documento({ temporalidade: null, emDossie: true }),
        // Corrente vencido (2 anos desde 2026-01-01 < 2030-06-15): apto para transferência.
        documento(),
        // Corrente em curso.
        documento({ dataDocumento: '2029-01-01' }),
        // Por ENCERRAMENTO_DOSSIE: Dossiê encerrado em 2027-01-01 + 2 anos < agora: apto.
        documento({ temporalidade: POR_ENCERRAMENTO, dataEncerramento: '2027-01-01' }),
        // Por ENCERRAMENTO_DOSSIE com o Dossiê aberto: a contagem não começou.
        documento({ temporalidade: POR_ENCERRAMENTO }),
        // Intermediária desde 2026-06-01 + 3 anos < agora: aguardando destinação.
        documento({ fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2026-06-01' }),
        // Intermediária em curso.
        documento({ fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2029-06-01' }),
        // Permanente: fim do ciclo, não conta em nada.
        documento({ fase: DOCUMENT_FASE.PERMANENTE, validade: '2000-01-01' }),
      ];

      const { body } = await resumo().expect(200);

      expect(body.data).toMatchObject({
        modoUso: 'GED',
        totalArquivos: 2,
        totalDocumentos: 10,
        armazenamentoTotalBytes: 1000,
        itensPendentesClassificacao: 3,
        documentosAptosTransferencia: 2,
        documentosAguardandoDestinacao: 1,
      });
      expect(body.data).not.toHaveProperty('documentosVencidos');
      expect(body.data).not.toHaveProperty('documentosConfidenciais');
    });
  });
});
