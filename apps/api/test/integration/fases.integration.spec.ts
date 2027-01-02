import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  Department,
  type Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DOCUMENT_FASE,
  Dossie,
  MODO_USO,
  NIVEL_ACESSO,
} from '@ged/database';
import type { DestinacaoFinal, ModoUso } from '@ged/database';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { AtualizarDossieUseCase } from '@/modules/dossies/use-cases/atualizar-dossie.use-case';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService, CLASSE_REPOSITORY } from '@/modules/classes/classes.service';
import { TEMPORALIDADE_REPOSITORY } from '@/modules/classes/temporalidades.service';
import { DossiesController } from '@/modules/dossies/dossies.controller';
import { ARQUIVO_REPOSITORY } from '@/modules/arquivos/arquivos.service';
import { DossiesService, DOSSIE_REPOSITORY } from '@/modules/dossies/dossies.service';
import type {
  CreateDossieData,
  IDossieRepository,
  UpdateDossieData,
} from '@/modules/dossies/interfaces/dossie-repository.interface';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type {
  IDocumentRepository,
  UpdateDocumentData,
} from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { InMemoryClasseRepository, InMemoryTemporalidadeRepository } from '../fakes/classes.fakes';
import { contaDoTokenEm } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const DOSSIE_ID = '44444444-4444-4444-8444-000000000001';
const HOJE = hojeNoFusoDaInstancia();

type DossieRow = Omit<Dossie, 'departamento' | 'arquivo' | 'classe' | 'temporalidade'>;
type DocumentRow = Omit<
  Document,
  'departamento' | 'classe' | 'temporalidade' | 'dossie' | 'faseDesde' | 'dataDocumento'
> & {
  faseDesde: Date | string;
  dataDocumento: Date | string;
};

class Banco {
  readonly classes = new InMemoryClasseRepository();
  readonly temporalidades = new InMemoryTemporalidadeRepository();
  readonly dossies = new Map<string, DossieRow>();
  readonly documents = new Map<string, DocumentRow>();
  readonly paraGuarda = new Set<string>();

  async carregarDocumento(id: string): Promise<Document | null> {
    const row = this.documents.get(id);
    if (!row) return null;
    const classe = row.classeId ? await this.classes.findById(row.classeId) : null;
    const temporalidade =
      this.temporalidades.rows.find((t) => t.id === row.temporalidadeId) ?? null;
    // Relação do Dossiê (com a sua Classe), como o repositório real carrega.
    const dossieRow = row.dossieId ? (this.dossies.get(row.dossieId) ?? null) : null;
    const dossie = dossieRow
      ? {
          ...dossieRow,
          classe: dossieRow.classeId ? await this.classes.findById(dossieRow.classeId) : null,
        }
      : null;
    return { ...row, classe, temporalidade, dossie } as unknown as Document;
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

  async reclassificar(id: string, classeId: string, temporalidadeId: string | null): Promise<void> {
    const dossie = this.banco.dossies.get(id);
    if (dossie) this.banco.dossies.set(id, { ...dossie, classeId, temporalidadeId: null });
    for (const doc of this.banco.documents.values()) {
      if (doc.dossieId === id) {
        this.banco.documents.set(doc.id, { ...doc, classeId: null, temporalidadeId });
      }
    }
  }

  async temDocumentoOculto(): Promise<boolean> {
    return false;
  }

  async temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return [...this.banco.documents.values()].some(
      (d) => d.dossieId === id && d.fase !== DOCUMENT_FASE.CORRENTE,
    );
  }

  async encerrar(): Promise<Dossie> {
    throw new Error('not used');
  }

  async reabrir(): Promise<Dossie> {
    throw new Error('not used');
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
    update: async (id: string, data: UpdateDocumentData) => {
      const current = banco.documents.get(id);
      if (!current) throw new Error('not found');
      banco.documents.set(id, { ...current, ...data });
      const loaded = await banco.carregarDocumento(id);
      if (!loaded) throw new Error('not found');
      return loaded;
    },
    restaurarDaLixeira: jest.fn(),
    findExpiradosNaLixeira: jest.fn(),
    apagarSeExpirado: jest.fn(),
    findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
    atualizarSePedidoPendente: jest.fn(),
  };
}

function fakeDataSource(banco: Banco): object {
  const manager = {
    update: async (_entity: unknown, id: string, data: Partial<DocumentRow>) => {
      const current = banco.documents.get(id);
      if (current) banco.documents.set(id, { ...current, ...data });
    },
    findOneOrFail: async (_entity: unknown, { where }: { where: { id: string } }) =>
      banco.carregarDocumento(where.id),
    // Só a Avaliação se confere assim: o Documento foi avaliado para guarda permanente?
    existsBy: async (_entity: unknown, { itemId }: { itemId: string }) => banco.paraGuarda.has(itemId),
  };
  return { manager, transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)) };
}

describe('Fases do Documento (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let banco: Banco;
  let modoAtual: ModoUso;
  let auditLog: jest.Mock;

  function token(): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local' })}`;
  }

  // usuário com a permissão de editar, mas sem departamento: não enxerga documento Restrito.
  function tokenViewerSemAcesso(): string {
    return `Bearer ${jwtService.sign({ sub: 'viewer-uuid', email: 'v@ged.local' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function classeComTemporalidade(
    codigo: string,
    destinacao: DestinacaoFinal = 'ELIMINACAO',
  ): Promise<{ classeId: string; temporalidadeId: string }> {
    const classe = await banco.classes.create({ codigo, nome: `Classe ${codigo}`, departamentoIds: [] });
    const temporalidadeId = await publicar(classe.id, destinacao);
    return { classeId: classe.id, temporalidadeId };
  }

  async function publicar(
    classeId: string,
    destinacao: DestinacaoFinal = 'ELIMINACAO',
    prazoCorrente = 1,
  ): Promise<string> {
    const row = await banco.temporalidades.publish({
      classeId,
      prazoCorrente,
      prazoIntermediario: 2,
      unidade: 'ANOS',
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao,
      vigenteDesde: '2020-01-01',
      criadoPor: null,
    });
    return row.id;
  }

  function documento(overrides: Partial<DocumentRow> = {}): DocumentRow {
    const row: DocumentRow = {
      id: DOC_ID,
      nome: 'Contrato',
      descricao: null,
      validade: null,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      fundamento: 'DADOS_PESSOAIS',
      fundamentoTexto: null,
      departamentoId: DEPT,
      classeId: null,
      temporalidadeId: null,
      semClasseDesde: null,
      dossieId: null,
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

  function dossie(overrides: Partial<DossieRow> = {}): DossieRow {
    const row: DossieRow = {
      id: DOSSIE_ID,
      nome: 'Dossiê',
      descricao: null,
      status: 'ABERTO',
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
      controllers: [DossiesController, DocumentsController],
      providers: [
        ClassesService,
        DossiesService,
        DocumentsService,
        { provide: CLASSE_REPOSITORY, useValue: banco.classes },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: banco.temporalidades },
        { provide: DOSSIE_REPOSITORY, useValue: new InMemoryDossieRepository(banco) },
        { provide: DOCUMENT_REPOSITORY, useValue: fakeDocumentRepository(banco) },
        {
          provide: getRepositoryToken(Department),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: DEPT }) },
        },
        { provide: ARQUIVO_REPOSITORY, useValue: { findById: jest.fn() } },
        {
          provide: getRepositoryToken(Dossie),
          useValue: {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(banco.dossies.get(where.id) ?? null),
          },
        },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(DocumentAccessUser),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        { provide: getDataSourceToken(), useValue: fakeDataSource(banco) },
        { provide: STORAGE_SERVICE, useValue: {} },
        { provide: UploadDocumentUseCase, useValue: { execute: jest.fn() } },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: { execute: jest.fn() } },
        { provide: AuditLogsService, useValue: { log: auditLog } },
        AtualizarDossieUseCase,
        { provide: NivelAcessoCascataService, useValue: { aplicarAoDossie: jest.fn() } },
        {
          provide: ModoUsoService,
          useValue: {
            permite: (modos: readonly ModoUso[]) => Promise.resolve(modos.includes(modoAtual)),
          },
        },
        JwtStrategy,
        contaDoTokenEm((sub) => (sub === 'viewer-uuid' ? [] : 'TODOS')),
        Reflector,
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

  describe('estado derivado no GED', () => {
    it('should expose aptoTransferencia, faseDesde and the Destinação of the versão fixada', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId });

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          fase: DOCUMENT_FASE.CORRENTE,
          faseDesde: '2020-01-01',
          destinacao: 'ELIMINACAO',
          vencimentoCorrente: '2021-01-01',
          aptoTransferencia: true,
          aguardandoDestinacao: false,
        }),
      );
    });

    it('should expose aguardandoDestinacao once the prazo intermediário is cumprido', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2021-01-01' });

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          fase: DOCUMENT_FASE.INTERMEDIARIA,
          vencimentoIntermediario: '2023-01-01',
          aptoTransferencia: false,
          aguardandoDestinacao: true,
        }),
      );
    });
  });

  describe('PATCH /documents/:id/transferir', () => {
    it('should move CORRENTE → INTERMEDIARIA from today and audit the change of Fase', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId });

      const { body } = await http()
        .patch(`/documents/${DOC_ID}/transferir`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: HOJE }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'TRANSFERIR_DOCUMENTO',
          usuarioId: 'user-uuid-1',
          entidadeId: DOC_ID,
          dadosAnteriores: { fase: DOCUMENT_FASE.CORRENTE, faseDesde: '2020-01-01' },
          dadosNovos: { fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: HOJE },
        }),
      );
    });

    it('should ask for a justificativa before the end of the deadline, and audit it', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId, dataDocumento: HOJE });
      const transferir = (corpo?: object) =>
        http().patch(`/documents/${DOC_ID}/transferir`).set('Authorization', token()).send(corpo);

      for (const corpo of [undefined, {}, { justificativa: '   ' }]) await transferir(corpo).expect(400);
      expect(banco.documents.get(DOC_ID)?.fase).toBe(DOCUMENT_FASE.CORRENTE);

      await transferir({ justificativa: 'Mudança de prédio' }).expect(200);
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'TRANSFERIR_DOCUMENTO',
          dadosNovos: { fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: HOJE, justificativa: 'Mudança de prédio' },
        }),
      );
    });

    it('should refuse a document that is not CORRENTE', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http().patch(`/documents/${DOC_ID}/transferir`).set('Authorization', token()).expect(409);
    });
  });

  describe('PATCH /documents/:id/recolher', () => {
    it('should move INTERMEDIARIA → PERMANENTE a document avaliado for guarda permanente, audited', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2021-01-01' });
      banco.paraGuarda.add(DOC_ID);

      const { body } = await http()
        .patch(`/documents/${DOC_ID}/recolher`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          fase: DOCUMENT_FASE.PERMANENTE,
          faseDesde: HOJE,
          aguardandoDestinacao: false,
        }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'RECOLHER_DOCUMENTO',
          entidadeId: DOC_ID,
          dadosAnteriores: { fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2021-01-01' },
          dadosNovos: { fase: DOCUMENT_FASE.PERMANENTE, faseDesde: HOJE },
        }),
      );
    });

    it.each([
      ['was not avaliado, even if its Destinação is Guarda permanente', '2021-01-01', false],
      ['has not met its deadline, even if avaliado', HOJE, true],
    ])('should refuse a document that %s', async (_caso, faseDesde, avaliado) => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde });
      if (avaliado) banco.paraGuarda.add(DOC_ID);

      const { body } = await http()
        .patch(`/documents/${DOC_ID}/recolher`)
        .set('Authorization', token())
        .expect(409);

      expect(body.error.message).toBe(
        'Só documentos com os prazos cumpridos e avaliados para guarda permanente podem ser recolhidos',
      );
      expect(banco.documents.get(DOC_ID)?.fase).toBe(DOCUMENT_FASE.INTERMEDIARIA);
    });

    it('should refuse a document still in the Fase Corrente', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
      documento({ classeId, temporalidadeId });

      await http().patch(`/documents/${DOC_ID}/recolher`).set('Authorization', token()).expect(409);
    });

    it('should refuse in modo RED', async () => {
      modoAtual = MODO_USO.RED;
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http().patch(`/documents/${DOC_ID}/recolher`).set('Authorization', token()).expect(403);
    });
  });

  describe('PATCH /documents/:id/adotar-temporalidade-vigente', () => {
    it('should pin the versão vigente of the Classe and audit the old and new versão', async () => {
      const { classeId, temporalidadeId: v1 } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId: v1 });
      const v2 = await publicar(classeId, 'ELIMINACAO', 10);

      const { body } = await http()
        .patch(`/documents/${DOC_ID}/adotar-temporalidade-vigente`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          temporalidadeId: v2,
          temporalidadeVersao: 2,
          vencimentoCorrente: '2030-01-01',
          aptoTransferencia: false,
        }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ADOTAR_TEMPORALIDADE_VIGENTE',
          entidadeId: DOC_ID,
          dadosAnteriores: { temporalidadeId: v1, temporalidadeVersao: 1 },
          dadosNovos: { temporalidadeId: v2, temporalidadeVersao: 2 },
        }),
      );
    });

    it('should use the Classe do Dossiê for a document inside a Dossiê', async () => {
      const { classeId, temporalidadeId: v1 } = await classeComTemporalidade('010.1');
      dossie({ classeId, temporalidadeId: v1 });
      documento({ dossieId: DOSSIE_ID, temporalidadeId: v1 });
      const v2 = await publicar(classeId);

      const { body } = await http()
        .patch(`/documents/${DOC_ID}/adotar-temporalidade-vigente`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data.temporalidadeId).toBe(v2);
    });

    it('should refuse when the document already has the versão vigente', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId });

      await http()
        .patch(`/documents/${DOC_ID}/adotar-temporalidade-vigente`)
        .set('Authorization', token())
        .expect(409);
    });

    it('should refuse a document without Classe (na fila)', async () => {
      documento();

      await http()
        .patch(`/documents/${DOC_ID}/adotar-temporalidade-vigente`)
        .set('Authorization', token())
        .expect(409);
    });
  });

  describe('escopo de acesso nos atos de Fase e Temporalidade', () => {
    it.each([
      ['transferir', DOCUMENT_FASE.CORRENTE],
      ['recolher', DOCUMENT_FASE.INTERMEDIARIA],
      ['adotar-temporalidade-vigente', DOCUMENT_FASE.CORRENTE],
    ])(
      'should answer 404 and change nothing on PATCH /documents/:id/%s for a document out of the user scope',
      async (acao, fase) => {
        const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
        documento({ classeId, temporalidadeId, fase, nivelAcesso: NIVEL_ACESSO.RESTRITO });
        await publicar(classeId, 'GUARDA_PERMANENTE');
        const antes = { ...banco.documents.get(DOC_ID) };

        await http()
          .patch(`/documents/${DOC_ID}/${acao}`)
          .set('Authorization', tokenViewerSemAcesso())
          .expect(404);

        expect(banco.documents.get(DOC_ID)).toEqual(antes);
        expect(auditLog).not.toHaveBeenCalled();
      },
    );

    // Ver não basta para alterar: Público de outro departamento é visível, não alterável.
    it.each([
      ['transferir', DOCUMENT_FASE.CORRENTE],
      ['recolher', DOCUMENT_FASE.INTERMEDIARIA],
      ['adotar-temporalidade-vigente', DOCUMENT_FASE.CORRENTE],
    ])(
      'should answer 403 and change nothing on PATCH /documents/:id/%s for a Público document of another departamento',
      async (acao, fase) => {
        const { classeId, temporalidadeId } = await classeComTemporalidade('010.1', 'GUARDA_PERMANENTE');
        documento({ classeId, temporalidadeId, fase, nivelAcesso: NIVEL_ACESSO.PUBLICO });
        await publicar(classeId, 'GUARDA_PERMANENTE');
        const antes = { ...banco.documents.get(DOC_ID) };

        await http().get(`/documents/${DOC_ID}`).set('Authorization', tokenViewerSemAcesso()).expect(200);
        await http()
          .patch(`/documents/${DOC_ID}/${acao}`)
          .set('Authorization', tokenViewerSemAcesso())
          .expect(403);

        expect(banco.documents.get(DOC_ID)).toEqual(antes);
        expect(auditLog).not.toHaveBeenCalled();
      },
    );
  });

  describe('Fase protege a classificação', () => {
    it('should refuse reclassifying a Dossiê with a document out of the Fase Corrente', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      const outra = await classeComTemporalidade('010.2');
      dossie({ classeId });
      documento({ dossieId: DOSSIE_ID, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http()
        .patch(`/dossies/${DOSSIE_ID}`)
        .set('Authorization', token())
        .send({ classeId: outra.classeId })
        .expect(409);

      expect(banco.documents.get(DOC_ID)?.temporalidadeId).toBe(temporalidadeId);
    });

    it('should refuse reclassifying an avulso document out of the Fase Corrente', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      const outra = await classeComTemporalidade('010.2');
      documento({ classeId, temporalidadeId, fase: DOCUMENT_FASE.INTERMEDIARIA });

      await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ classeId: outra.classeId })
        .expect(409);
    });
  });

  describe('modo RED', () => {
    beforeEach(() => {
      modoAtual = MODO_USO.RED;
    });

    it('should omit Fase, prazos and Destinação from Documento responses', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      documento({ classeId, temporalidadeId });

      const unico = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      const lista = await http().get(`/documents?departamentoId=${DEPT}`).set('Authorization', token()).expect(200);

      for (const doc of [unico.body.data, lista.body.data.data[0]]) {
        expect(doc).toEqual(expect.objectContaining({ id: DOC_ID, classeId }));
        for (const campo of [
          'fase',
          'faseDesde',
          'temporalidadeId',
          'temporalidadeVersao',
          'destinacao',
          'vencimentoCorrente',
          'vencimentoIntermediario',
          'aptoTransferencia',
          'aguardandoDestinacao',
        ]) {
          expect(doc).not.toHaveProperty(campo);
        }
      }
    });

    it('should omit the Temporalidade from Dossiê responses', async () => {
      const { classeId, temporalidadeId } = await classeComTemporalidade('010.1');
      dossie({ classeId, temporalidadeId });

      const { body } = await http().get(`/dossies/${DOSSIE_ID}`).set('Authorization', token()).expect(200);

      expect(body.data).toEqual(expect.objectContaining({ id: DOSSIE_ID, classeId }));
      expect(body.data).not.toHaveProperty('temporalidadeId');
    });
  });
});
