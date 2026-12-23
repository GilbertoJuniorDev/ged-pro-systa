import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  ARQUIVO_STATUS,
  Arquivo,
  Department,
  type Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DOCUMENT_FASE,
  DOSSIE_STATUS,
  Dossie,
  MODO_USO,
  NIVEL_ACESSO,
} from '@ged/database';
import type { EventoInicio, ModoUso } from '@ged/database';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService, CLASSE_REPOSITORY } from '@/modules/classes/classes.service';
import { TEMPORALIDADE_REPOSITORY } from '@/modules/classes/temporalidades.service';
import { DossiesController } from '@/modules/dossies/dossies.controller';
import { DossiesService, DOSSIE_REPOSITORY } from '@/modules/dossies/dossies.service';
import type {
  CreateDossieData,
  EncerramentoDossie,
  IDossieRepository,
  UpdateDossieData,
} from '@/modules/dossies/interfaces/dossie-repository.interface';
import { ArquivosController } from '@/modules/arquivos/arquivos.controller';
import { ArquivosService, ARQUIVO_REPOSITORY } from '@/modules/arquivos/arquivos.service';
import type {
  EncerramentoArquivo,
  DossiesNoArquivo,
  FixacaoTemporalidade,
  IArquivoRepository,
  UpdateArquivoData,
} from '@/modules/arquivos/interfaces/arquivo-repository.interface';
import { CreateArquivoUseCase } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { EnderecamentoService } from '@/modules/enderecamento/enderecamento.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type { IDocumentRepository } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { InMemoryClasseRepository, InMemoryTemporalidadeRepository } from '../fakes/classes.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const DOC_2 = '33333333-3333-4333-8333-333333333334';
const DOSSIE_ID = '44444444-4444-4444-8444-000000000001';
const ARQUIVO_ID = '55555555-5555-4555-8555-000000000001';
const HOJE = hojeNoFusoDaInstancia();

type DossieRow = Omit<Dossie, 'departamento' | 'arquivo' | 'classe' | 'temporalidade'>;
type ArquivoRow = Omit<Arquivo, 'enderecamento'>;
type DocumentRow = Omit<
  Document,
  | 'departamento'
  | 'classe'
  | 'temporalidade'
  | 'dossie'
  | 'faseDesde'
  | 'dataDocumento'
> & {
  faseDesde: Date | string;
  dataDocumento: Date | string;
};

class Banco {
  readonly classes = new InMemoryClasseRepository();
  readonly temporalidades = new InMemoryTemporalidadeRepository();
  readonly arquivos = new Map<string, ArquivoRow>();
  readonly dossies = new Map<string, DossieRow>();
  readonly documents = new Map<string, DocumentRow>();

  async carregarDocumento(id: string): Promise<Document | null> {
    const row = this.documents.get(id);
    if (!row) return null;
    const classe = row.classeId ? await this.classes.findById(row.classeId) : null;
    const temporalidade =
      this.temporalidades.rows.find((t) => t.id === row.temporalidadeId) ?? null;
    // Relações do Dossiê (Classe e Arquivo), como o repositório real carrega.
    const dossieRow = row.dossieId ? (this.dossies.get(row.dossieId) ?? null) : null;
    const dossie = dossieRow
      ? {
          ...dossieRow,
          classe: dossieRow.classeId ? await this.classes.findById(dossieRow.classeId) : null,
          arquivo: dossieRow.arquivoId ? (this.arquivos.get(dossieRow.arquivoId) ?? null) : null,
        }
      : null;
    return { ...row, classe, temporalidade, dossie } as unknown as Document;
  }

  documentosDoArquivo(arquivoId: string): DocumentRow[] {
    return [...this.documents.values()].filter(
      (d) => d.dossieId !== null && this.dossies.get(d.dossieId)?.arquivoId === arquivoId,
    );
  }

  fixarTemporalidade(fixacao: FixacaoTemporalidade): void {
    for (const doc of this.documents.values()) {
      if (doc.dossieId === fixacao.dossieId && doc.fase === DOCUMENT_FASE.CORRENTE) {
        this.documents.set(doc.id, { ...doc, temporalidadeId: fixacao.temporalidadeId });
      }
    }
  }
}

class InMemoryDossieRepository implements IDossieRepository {
  constructor(private readonly banco: Banco) {}

  async findAll(): Promise<{ data: Dossie[]; total: number; page: number; limit: number }> {
    const data = [...this.banco.dossies.values()] as Dossie[];
    return { data, total: data.length, page: 1, limit: 20 };
  }

  async count(): Promise<number> {
    throw new Error('not used');
  }

  async findById(id: string): Promise<Dossie | null> {
    return (this.banco.dossies.get(id) as Dossie | undefined) ?? null;
  }

  async create(_data: CreateDossieData): Promise<Dossie> {
    throw new Error('not used');
  }

  async update(id: string, data: UpdateDossieData): Promise<Dossie> {
    const current = this.banco.dossies.get(id);
    if (!current) throw new Error('not found');
    const next = { ...current, ...data };
    this.banco.dossies.set(id, next);
    return next as Dossie;
  }

  async delete(id: string): Promise<void> {
    this.banco.dossies.delete(id);
  }

  async countDocumentsByDossie(ids: readonly string[]): Promise<Map<string, number>> {
    const docs = [...this.banco.documents.values()];
    return new Map(ids.map((id) => [id, docs.filter((d) => d.dossieId === id).length]));
  }

  async reclassificar(): Promise<void> {
    throw new Error('not used');
  }

  async temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return [...this.banco.documents.values()].some(
      (d) => d.dossieId === id && d.fase !== DOCUMENT_FASE.CORRENTE,
    );
  }

  async encerrar(id: string, encerramento: EncerramentoDossie): Promise<Dossie> {
    const current = this.banco.dossies.get(id);
    if (!current) throw new Error('not found');
    const next = {
      ...current,
      status: DOSSIE_STATUS.ENCERRADO,
      dataEncerramento: encerramento.dataEncerramento,
      temporalidadeId: encerramento.temporalidadeId,
    };
    this.banco.dossies.set(id, next);
    if (encerramento.temporalidadeId !== null) {
      this.banco.fixarTemporalidade({ dossieId: id, temporalidadeId: encerramento.temporalidadeId });
    }
    return next as Dossie;
  }

  async reabrir(id: string): Promise<Dossie> {
    const current = this.banco.dossies.get(id);
    if (!current) throw new Error('not found');
    const next = {
      ...current,
      status: DOSSIE_STATUS.ABERTO,
      dataEncerramento: null,
      temporalidadeId: null,
    };
    this.banco.dossies.set(id, next);
    return next as Dossie;
  }
}

class InMemoryArquivoRepository implements IArquivoRepository {
  constructor(private readonly banco: Banco) {}

  async findAll(): Promise<{ data: Arquivo[]; total: number; page: number; limit: number }> {
    const data = [...this.banco.arquivos.values()] as Arquivo[];
    return { data, total: data.length, page: 1, limit: 20 };
  }

  async count(): Promise<number> {
    throw new Error('not used');
  }

  async findById(id: string): Promise<Arquivo | null> {
    return (this.banco.arquivos.get(id) as Arquivo | undefined) ?? null;
  }

  async update(id: string, data: UpdateArquivoData): Promise<Arquivo> {
    const current = this.banco.arquivos.get(id);
    if (!current) throw new Error('not found');
    const next = { ...current, ...data };
    this.banco.arquivos.set(id, next);
    return next as Arquivo;
  }

  async delete(id: string): Promise<void> {
    this.banco.arquivos.delete(id);
  }

  async findDepartamentoIds(): Promise<string[]> {
    return [];
  }

  async findDepartamentoIdsByArquivos(): Promise<Map<string, string[]>> {
    return new Map();
  }

  async syncDepartamentos(): Promise<void> {
    return undefined;
  }

  async countDossiesByArquivo(ids: readonly string[]): Promise<Map<string, DossiesNoArquivo>> {
    const dossies = [...this.banco.dossies.values()];
    return new Map(
      ids.map((id) => {
        const visiveis = dossies.filter((d) => d.arquivoId === id).length;
        return [id, { visiveis, temDossies: visiveis > 0 }];
      }),
    );
  }

  async findDossiesAbertos(
    arquivoId: string,
  ): Promise<{ readonly id: string; readonly classeId: string | null }[]> {
    return [...this.banco.dossies.values()]
      .filter((d) => d.arquivoId === arquivoId && d.status === DOSSIE_STATUS.ABERTO)
      .map((d) => ({ id: d.id, classeId: d.classeId }));
  }

  async encerrar(id: string, encerramento: EncerramentoArquivo): Promise<Arquivo> {
    for (const fixacao of encerramento.fixacoes) {
      this.banco.fixarTemporalidade(fixacao);
    }
    return this.update(id, {
      status: ARQUIVO_STATUS.ENCERRADO,
      dataEncerramento: encerramento.dataEncerramento,
      encerradoPorId: encerramento.encerradoPorId,
    });
  }

  async temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return this.banco.documentosDoArquivo(id).some((d) => d.fase !== DOCUMENT_FASE.CORRENTE);
  }

  async findResponsavel(): Promise<null> {
    return null;
  }

  async findResponsaveisDisponiveis(): Promise<[]> {
    return [];
  }
}

function fakeDocumentRepository(banco: Banco): IDocumentRepository {
  return {
    count: jest.fn(),
    findAll: async () => {
      const data = await Promise.all(
        [...banco.documents.keys()].map((id) => banco.carregarDocumento(id)),
      );
      const docs = data.filter((d): d is Document => d !== null);
      return { data: docs, total: docs.length, page: 1, limit: 20 };
    },
    findById: (id: string) => banco.carregarDocumento(id),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findExpiradosNaLixeira: jest.fn(),
    findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
    atualizarSePedidoPendente: jest.fn(),
  };
}

describe('Encerrar e reabrir Dossiê e Arquivo (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let banco: Banco;
  let modoAtual: ModoUso;
  let auditLog: jest.Mock;

  function token(): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local', role: 'ADMIN' })}`;
  }

  // VIEWER com as permissões de gestão, mas sem departamento: não enxerga o Dossiê nem o Arquivo.
  function tokenViewerSemAcesso(): string {
    return `Bearer ${jwtService.sign({ sub: 'viewer-uuid', email: 'v@ged.local', role: 'VIEWER' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function classeComTemporalidade(
    eventoInicio: EventoInicio = 'ENCERRAMENTO_DOSSIE',
  ): Promise<{ classeId: string; temporalidadeId: string }> {
    const classe = await banco.classes.create({ codigo: '010.1', nome: 'Contratos', departamentoIds: [] });
    const temporalidadeId = await publicar(classe.id, eventoInicio);
    return { classeId: classe.id, temporalidadeId };
  }

  async function publicar(
    classeId: string,
    eventoInicio: EventoInicio = 'ENCERRAMENTO_DOSSIE',
  ): Promise<string> {
    const row = await banco.temporalidades.publish({
      classeId,
      prazoCorrente: 1,
      prazoIntermediario: 2,
      unidade: 'ANOS',
      eventoInicio,
      destinacao: 'ELIMINACAO',
      vigenteDesde: '2020-01-01',
      criadoPor: null,
    });
    return row.id;
  }

  function arquivo(overrides: Partial<ArquivoRow> = {}): ArquivoRow {
    const row: ArquivoRow = {
      id: ARQUIVO_ID,
      codigo: 'ARQ-2020-001',
      ano: 2020,
      sequencia: 1,
      nome: 'Caixa 1',
      descricao: null,
      status: ARQUIVO_STATUS.ABERTO,
      dataEncerramento: null,
      encerradoPorId: null,
      enderecamentoId: null,
      suporte: 'FISICO',
      responsavelId: null,
      responsavel: null,
      dataAbertura: '2020-01-01',
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      departamentoId: DEPT,
      departamento: { nome: 'Financeiro' } as Department,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-01-01T00:00:00Z'),
      ...overrides,
    };
    banco.arquivos.set(row.id, row);
    return row;
  }

  function dossie(overrides: Partial<DossieRow> = {}): DossieRow {
    const row: DossieRow = {
      id: DOSSIE_ID,
      nome: 'Dossiê',
      descricao: null,
      status: DOSSIE_STATUS.ABERTO,
      dataAbertura: new Date('2020-01-01T00:00:00Z'),
      dataEncerramento: null,
      departamentoId: DEPT,
      arquivoId: null,
      classeId: null,
      temporalidadeId: null,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      interessadoNome: null,
      interessadoDocumento: null,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-01-01T00:00:00Z'),
      ...overrides,
    };
    banco.dossies.set(row.id, row);
    return row;
  }

  function documento(overrides: Partial<DocumentRow> = {}): DocumentRow {
    const row: DocumentRow = {
      id: DOC_ID,
      nome: 'Contrato',
      descricao: null,
      validade: null,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      departamentoId: DEPT,
      classeId: null,
      temporalidadeId: null,
      semClasseDesde: null,
      dossieId: DOSSIE_ID,
      fase: DOCUMENT_FASE.CORRENTE,
      faseDesde: '2020-01-01',
      numeroProtocolo: '2020/000001',
      hashSha256: null,
      dataDocumento: '2020-01-01',
      origem: null,
      tipoDocumentalId: null,
      tipoDocumental: null,
      interessadoNome: null,
      interessadoDocumento: null,
      arquivoNome: 'contrato.pdf',
      arquivoChave: 'chave',
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 10,
      isActive: true,
      destaque: false,
      exigeCadastro: false,
      criadoPor: null,
      excluidoEm: null,
      motivoExclusao: null,
      excluidoPor: null,
      exclusaoSolicitadaEm: null,
      exclusaoSolicitadaPor: null,
      motivoExclusaoSolicitada: null,
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-01-01T00:00:00Z'),
      ...overrides,
    };
    banco.documents.set(row.id, row);
    return row;
  }

  beforeEach(async () => {
    banco = new Banco();
    modoAtual = MODO_USO.GED;
    auditLog = jest.fn().mockResolvedValue(undefined);

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DossiesController, ArquivosController, DocumentsController],
      providers: [
        ClassesService,
        DossiesService,
        ArquivosService,
        DocumentsService,
        { provide: CLASSE_REPOSITORY, useValue: banco.classes },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: banco.temporalidades },
        { provide: DOSSIE_REPOSITORY, useValue: new InMemoryDossieRepository(banco) },
        { provide: ARQUIVO_REPOSITORY, useValue: new InMemoryArquivoRepository(banco) },
        { provide: DOCUMENT_REPOSITORY, useValue: fakeDocumentRepository(banco) },
        { provide: CreateArquivoUseCase, useValue: { execute: jest.fn() } },
        { provide: EnderecamentoService, useValue: {} },
        {
          provide: getRepositoryToken(Department),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: DEPT }) },
        },
        {
          provide: getRepositoryToken(Arquivo),
          useValue: {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(banco.arquivos.get(where.id) ?? null),
          },
        },
        {
          provide: getRepositoryToken(Dossie),
          useValue: {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(banco.dossies.get(where.id) ?? null),
          },
        },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: {
            find: jest.fn().mockResolvedValue([]),
            exists: jest.fn().mockResolvedValue(false),
          },
        },
        {
          provide: getRepositoryToken(DocumentAccessUser),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        { provide: getDataSourceToken(), useValue: { transaction: jest.fn() } },
        { provide: STORAGE_SERVICE, useValue: {} },
        { provide: UploadDocumentUseCase, useValue: { execute: jest.fn() } },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: { execute: jest.fn() } },
        { provide: AuditLogsService, useValue: { log: auditLog } },
        {
          provide: USER_PERMISSIONS_SERVICE,
          useValue: { hasPermission: jest.fn().mockResolvedValue(true) },
        },
        { provide: UserDepartmentsService, useValue: { findByUserId: jest.fn().mockResolvedValue([]) } },
        { provide: NivelAcessoCascataService, useValue: {} },
        {
          provide: ModoUsoService,
          useValue: {
            permite: (modos: readonly ModoUso[]) => Promise.resolve(modos.includes(modoAtual)),
          },
        },
        JwtStrategy,
        Reflector,
        RolesGuard,
        PermissionsGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
        { provide: APP_GUARD, useClass: ModoUsoGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('PATCH /dossies/:id/encerrar', () => {
    it('should close the Dossiê today and expose status and dates', async () => {
      dossie();

      const { body } = await http()
        .patch(`/dossies/${DOSSIE_ID}/encerrar`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          status: DOSSIE_STATUS.ENCERRADO,
          dataAbertura: '2020-01-01',
          dataEncerramento: HOJE,
        }),
      );
      expect(body.data).not.toHaveProperty('isActive');
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ENCERRAR_DOSSIE',
          entidadeId: DOSSIE_ID,
          dadosAnteriores: { status: DOSSIE_STATUS.ABERTO, dataEncerramento: null },
          dadosNovos: expect.objectContaining({ status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: HOJE }),
        }),
      );
    });

    it('should pin the versão vigente of the Temporalidade on the Dossiê and its documents in the Fase Corrente', async () => {
      const { classeId, temporalidadeId: v1 } = await classeComTemporalidade();
      dossie({ classeId });
      documento({ temporalidadeId: v1 });
      documento({ id: DOC_2, temporalidadeId: v1, fase: DOCUMENT_FASE.INTERMEDIARIA });
      const v2 = await publicar(classeId);

      const { body } = await http()
        .patch(`/dossies/${DOSSIE_ID}/encerrar`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data.temporalidadeId).toBe(v2);
      expect(banco.documents.get(DOC_ID)?.temporalidadeId).toBe(v2);
      // Documento fora da Corrente não muda de versão: adotar a nova é ato explícito.
      expect(banco.documents.get(DOC_2)?.temporalidadeId).toBe(v1);
    });

    it('should start the prazo of documents counted from ENCERRAMENTO_DOSSIE', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('ENCERRAMENTO_DOSSIE');
      dossie({ classeId });
      documento({ temporalidadeId });

      const antes = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(antes.body.data.vencimentoCorrente).toBeNull();

      await http().patch(`/dossies/${DOSSIE_ID}/encerrar`).set('Authorization', token()).expect(200);

      const depois = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      const umAnoDepois = `${Number(HOJE.slice(0, 4)) + 1}${HOJE.slice(4)}`;
      expect(depois.body.data).toEqual(
        expect.objectContaining({ vencimentoCorrente: umAnoDepois, aptoTransferencia: false }),
      );
    });

    it('should make a document apto para transferência once the prazo since the encerramento is cumprido', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('ENCERRAMENTO_DOSSIE');
      dossie({
        classeId,
        temporalidadeId,
        status: DOSSIE_STATUS.ENCERRADO,
        dataEncerramento: '2020-06-01' as unknown as Date,
      });
      documento({ temporalidadeId });

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ vencimentoCorrente: '2021-06-01', aptoTransferencia: true }),
      );
    });

    it('should refuse a Dossiê already closed', async () => {
      dossie({ status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01') });

      await http().patch(`/dossies/${DOSSIE_ID}/encerrar`).set('Authorization', token()).expect(409);
    });

    it('should refuse a Dossiê inside a closed Arquivo', async () => {
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01') });
      dossie({ arquivoId: ARQUIVO_ID });

      await http().patch(`/dossies/${DOSSIE_ID}/encerrar`).set('Authorization', token()).expect(409);
    });

    it('should answer 404 to a user outside the Dossiê scope', async () => {
      dossie();

      await http()
        .patch(`/dossies/${DOSSIE_ID}/encerrar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);
      expect(banco.dossies.get(DOSSIE_ID)?.status).toBe(DOSSIE_STATUS.ABERTO);
    });
  });

  describe('PATCH /dossies/:id/reabrir', () => {
    function dossieEncerrado(): void {
      dossie({ status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: '2020-06-01' as unknown as Date });
    }

    it('should reopen with a motivo, clear data_encerramento and audit the motivo', async () => {
      dossieEncerrado();
      documento();

      const { body } = await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Documento juntado por engano' })
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ status: DOSSIE_STATUS.ABERTO, dataEncerramento: null }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'REABRIR_DOSSIE',
          entidadeId: DOSSIE_ID,
          dadosAnteriores: { status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: '2020-06-01' },
          dadosNovos: { status: DOSSIE_STATUS.ABERTO, motivo: 'Documento juntado por engano' },
        }),
      );
    });

    it('should cancel the contagem of documents counted from ENCERRAMENTO_DOSSIE', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('ENCERRAMENTO_DOSSIE');
      dossie({
        classeId,
        temporalidadeId,
        status: DOSSIE_STATUS.ENCERRADO,
        dataEncerramento: '2020-06-01' as unknown as Date,
      });
      documento({ temporalidadeId });

      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Faltou documento' })
        .expect(200);

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(body.data).toEqual(
        expect.objectContaining({ vencimentoCorrente: null, aptoTransferencia: false }),
      );
    });

    it('should require a motivo', async () => {
      dossieEncerrado();

      await http().patch(`/dossies/${DOSSIE_ID}/reabrir`).set('Authorization', token()).send({}).expect(400);
      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: '   ' })
        .expect(400);
      expect(banco.dossies.get(DOSSIE_ID)?.status).toBe(DOSSIE_STATUS.ENCERRADO);
    });

    it('should refuse when a document is out of the Fase Corrente', async () => {
      dossieEncerrado();
      documento({ fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Faltou documento' })
        .expect(409);
      expect(banco.dossies.get(DOSSIE_ID)?.status).toBe(DOSSIE_STATUS.ENCERRADO);
    });

    it('should refuse a Dossiê already open', async () => {
      dossie();

      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Faltou documento' })
        .expect(409);
    });

    it('should answer 404 to a user outside the Dossiê scope', async () => {
      dossieEncerrado();

      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ motivo: 'Faltou documento' })
        .expect(404);
    });
  });

  describe('Arquivo', () => {
    it('should close the Arquivo as ENCERRADO pinning the versão vigente on documents of its open Dossiês', async () => {
      const { classeId, temporalidadeId: v1 } = await classeComTemporalidade();
      arquivo();
      dossie({ classeId, arquivoId: ARQUIVO_ID });
      documento({ temporalidadeId: v1 });
      const v2 = await publicar(classeId);

      const { body } = await http()
        .patch(`/arquivos/${ARQUIVO_ID}/encerrar`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data.status).toBe(ARQUIVO_STATUS.ENCERRADO);
      expect(banco.documents.get(DOC_ID)?.temporalidadeId).toBe(v2);
    });

    it('should start the prazo by ENCERRAMENTO_DOSSIE of documents whose Dossiê is in the closed Arquivo', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('ENCERRAMENTO_DOSSIE');
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01T12:00:00Z') });
      dossie({ classeId, arquivoId: ARQUIVO_ID });
      documento({ temporalidadeId });

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ vencimentoCorrente: '2021-06-01', aptoTransferencia: true }),
      );
    });

    it('should reopen with a motivo, clearing the encerramento, audited', async () => {
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01T12:00:00Z') });
      dossie({ arquivoId: ARQUIVO_ID });
      documento();

      const { body } = await http()
        .patch(`/arquivos/${ARQUIVO_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Caixa reaberta para juntada' })
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ status: ARQUIVO_STATUS.ABERTO, dataEncerramento: null }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'REABRIR_ARQUIVO',
          entidadeId: ARQUIVO_ID,
          dadosNovos: { status: ARQUIVO_STATUS.ABERTO, motivo: 'Caixa reaberta para juntada' },
        }),
      );
    });

    it('should require a motivo to reopen', async () => {
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01T12:00:00Z') });

      await http().patch(`/arquivos/${ARQUIVO_ID}/reabrir`).set('Authorization', token()).send({}).expect(400);
    });

    it('should refuse to reopen when a document of the Arquivo is out of the Fase Corrente', async () => {
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01T12:00:00Z') });
      dossie({ arquivoId: ARQUIVO_ID });
      documento({ fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http()
        .patch(`/arquivos/${ARQUIVO_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Caixa reaberta para juntada' })
        .expect(409);
      expect(banco.arquivos.get(ARQUIVO_ID)?.status).toBe(ARQUIVO_STATUS.ENCERRADO);
    });

    it('should answer 404 to a user outside the Arquivo scope', async () => {
      arquivo();

      await http()
        .patch(`/arquivos/${ARQUIVO_ID}/encerrar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);
      expect(banco.arquivos.get(ARQUIVO_ID)?.status).toBe(ARQUIVO_STATUS.ABERTO);
    });
  });

  describe('Situação no RED', () => {
    beforeEach(() => {
      modoAtual = MODO_USO.RED;
    });

    it('should show Ativo for a document whose Dossiê is open', async () => {
      dossie();
      documento();

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data.situacao).toBe('ATIVO');
      expect(body.data).not.toHaveProperty('fase');
    });

    it('should show Ativo for a document avulso', async () => {
      documento({ dossieId: null });

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data.situacao).toBe('ATIVO');
    });

    it('should show Arquivado once the Dossiê is closed, and Ativo again after reopening', async () => {
      dossie();
      documento();

      await http().patch(`/dossies/${DOSSIE_ID}/encerrar`).set('Authorization', token()).expect(200);
      const encerrado = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(encerrado.body.data.situacao).toBe('ARQUIVADO');

      await http()
        .patch(`/dossies/${DOSSIE_ID}/reabrir`)
        .set('Authorization', token())
        .send({ motivo: 'Faltou documento' })
        .expect(200);
      const reaberto = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(reaberto.body.data.situacao).toBe('ATIVO');
    });

    it('should show Arquivado when the Arquivo of its Dossiê is closed', async () => {
      arquivo({ status: ARQUIVO_STATUS.ENCERRADO, dataEncerramento: new Date('2020-06-01T12:00:00Z') });
      dossie({ arquivoId: ARQUIVO_ID });
      documento();

      const { body } = await http().get(`/documents?page=1`).set('Authorization', token()).expect(200);

      expect(body.data.data[0].situacao).toBe('ARQUIVADO');
    });

    it('should not expose the Situação in GED', async () => {
      modoAtual = MODO_USO.GED;
      dossie();
      documento();

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).not.toHaveProperty('situacao');
    });
  });
});
