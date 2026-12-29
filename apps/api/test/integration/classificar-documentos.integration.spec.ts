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
  type ModoUso,
  type NivelAcesso,
} from '@ged/database';
import { CABECALHO_DEPARTAMENTO_ATIVO, type PermissaoDoDepartamento } from '@ged/types';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService, CLASSE_REPOSITORY } from '@/modules/classes/classes.service';
import { TEMPORALIDADE_REPOSITORY } from '@/modules/classes/temporalidades.service';
import { DossiesController } from '@/modules/dossies/dossies.controller';
import { ARQUIVO_REPOSITORY } from '@/modules/arquivos/arquivos.service';
import { DossiesService, DOSSIE_REPOSITORY } from '@/modules/dossies/dossies.service';
import type {
  CreateDossieData,
  DossieQueryFilter,
  IDossieRepository,
  UpdateDossieData,
} from '@/modules/dossies/interfaces/dossie-repository.interface';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type {
  ConsultaDeDocumentos,
  IDocumentRepository,
} from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import {
  PROTOCOLO_REPOSITORY,
  type IProtocoloRepository,
} from '@/modules/documents/protocolo/protocolo.repository';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { ClassificarDocumentosController } from '@/modules/classificar-documentos/classificar-documentos.controller';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { ClassificarEmLoteUseCase } from '@/modules/classificar-documentos/use-cases/classificar-em-lote.use-case';
import {
  TiposDocumentaisService,
  TIPO_DOCUMENTAL_REPOSITORY,
} from '@/modules/tipos-documentais/tipos-documentais.service';
import { InMemoryClasseRepository, InMemoryTemporalidadeRepository } from '../fakes/classes.fakes';
import { InMemoryTipoDocumentalRepository } from '../fakes/tipos-documentais.fakes';
import { pdf } from '../fixtures/conteudos';
import { alcancadoPela, contaDoTokenEm } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const OUTRO_DEPT = '22222222-2222-4222-8222-222222222222';
const USUARIO = '55555555-5555-4555-8555-555555555555';
const OUTRO_USUARIO = '66666666-6666-4666-8666-666666666666';

type DossieRow = Omit<Dossie, 'departamento' | 'arquivo' | 'classe' | 'temporalidade'>;
type DocumentRow = Record<string, unknown> & {
  id: string;
  departamentoId: string | null;
  classeId: string | null;
  temporalidadeId: string | null;
  dossieId: string | null;
  criadoPor: string | null;
  nivelAcesso: NivelAcesso;
};

// Fakes em memória: o teste observa o comportamento pela API HTTP, não pelas chamadas.
class Banco {
  readonly classes = new InMemoryClasseRepository();
  readonly temporalidades = new InMemoryTemporalidadeRepository();
  readonly dossies = new Map<string, DossieRow>();
  readonly documents = new Map<string, DocumentRow>();
  readonly tiposDocumentais = new InMemoryTipoDocumentalRepository();
  private seq = 0;

  novoId(prefixo: string): string {
    this.seq += 1;
    return `${prefixo}-${String(this.seq).padStart(12, '0')}`;
  }

  // Documento com as relações que o repositório real carrega.
  async carregarDocumento(id: string): Promise<Document | null> {
    const row = this.documents.get(id);
    if (!row) return null;
    const classe = row.classeId ? await this.classes.findById(row.classeId) : null;
    const temporalidade =
      this.temporalidades.rows.find((t) => t.id === row.temporalidadeId) ?? null;
    const dossieRow = row.dossieId ? (this.dossies.get(row.dossieId) ?? null) : null;
    const dossie = dossieRow
      ? {
          ...dossieRow,
          classe: dossieRow.classeId ? await this.classes.findById(dossieRow.classeId) : null,
        }
      : null;
    const tipoDocumental =
      typeof row['tipoDocumentalId'] === 'string'
        ? await this.tiposDocumentais.findById(row['tipoDocumentalId'])
        : null;
    return { ...row, classe, temporalidade, dossie, tipoDocumental } as unknown as Document;
  }
}

class InMemoryDossieRepository implements IDossieRepository {
  constructor(private readonly banco: Banco) {}

  async findAll(filter: DossieQueryFilter) {
    const data = [...this.banco.dossies.values()].filter(
      (d) =>
        (filter.semClasse !== true || d.classeId === null) &&
        (!filter.departamentoId || d.departamentoId === filter.departamentoId) &&
        (!filter.allowedDepartamentoIds || filter.allowedDepartamentoIds.includes(d.departamentoId)),
    ) as Dossie[];
    return { data, total: data.length, page: filter.page ?? 1, limit: filter.limit ?? 20 };
  }

  async count(): Promise<number> {
    throw new Error('not used');
  }

  async findById(id: string): Promise<Dossie | null> {
    return (this.banco.dossies.get(id) as Dossie | undefined) ?? null;
  }

  async create(data: CreateDossieData): Promise<Dossie> {
    const row: DossieRow = {
      id: this.banco.novoId('44444444-4444-4444-8444'),
      nome: data.nome,
      descricao: data.descricao ?? null,
      status: 'ABERTO',
      dataAbertura: new Date(),
      dataEncerramento: null,
      departamentoId: data.departamentoId,
      arquivoId: data.arquivoId ?? null,
      classeId: data.classeId ?? null,
      temporalidadeId: null,
      nivelAcesso: data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO,
      interessadoNome: data.interessadoNome ?? null,
      interessadoDocumento: data.interessadoDocumento ?? null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    this.banco.dossies.set(row.id, row);
    return row as Dossie;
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

  async temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return [...this.banco.documents.values()].some(
      (d) => d.dossieId === id && d['fase'] !== DOCUMENT_FASE.CORRENTE,
    );
  }

  async encerrar(): Promise<Dossie> {
    throw new Error('not used');
  }

  async reabrir(): Promise<Dossie> {
    throw new Error('not used');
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
}

function fakeDocumentRepository(banco: Banco): IDocumentRepository {
  return {
    count: jest.fn(),
    findAll: async (filter: ConsultaDeDocumentos) => {
      const rows = [...banco.documents.values()].filter(
        (d) =>
          (filter.semDossie !== true || d.dossieId === null) &&
          (filter.semClasse !== true || d.classeId === null) &&
          (filter.departamentoId === undefined ||
            d.departamentoId === filter.departamentoId ||
            (filter.incluirSemDepartamento === true && d.departamentoId === null)) &&
          alcancadoPela(filter, d),
      );
      const data = await Promise.all(rows.map((r) => banco.carregarDocumento(r.id)));
      return {
        data: data.filter((d): d is Document => d !== null),
        total: rows.length,
        page: filter.page ?? 1,
        limit: filter.limit ?? 20,
      };
    },
    findById: (id: string) => banco.carregarDocumento(id),
    create: jest.fn(),
    update: jest.fn(),
    restaurarDaLixeira: jest.fn(),
    findExpiradosNaLixeira: jest.fn(),
    apagarSeExpirado: jest.fn(),
    findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
    atualizarSePedidoPendente: jest.fn(),
  };
}

// EntityManager mínimo para o Protocolar e o update transacional do DocumentsService.
function fakeDataSource(banco: Banco) {
  const manager = {
    create: (_entity: unknown, data: Record<string, unknown>) => ({ ...data }),
    save: async (_entity: unknown, data: Record<string, unknown>) => {
      const agora = new Date();
      const row: DocumentRow = {
        faseIntermediarioDesde: null,
        departamentoId: null,
        classeId: null,
        temporalidadeId: null,
        dossieId: null,
        criadoPor: null,
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        ...data,
        id: banco.novoId('33333333-3333-4333-8333'),
        isActive: true,
        createdAt: agora,
        updatedAt: agora,
      };
      banco.documents.set(row.id, row);
      return row;
    },
    // Critério por id (string) ou por igualdade de campos ({ dossieId }).
    update: async (
      entity: unknown,
      criterio: string | Record<string, unknown>,
      data: Record<string, unknown>,
    ) => {
      const tabela: Map<string, Record<string, unknown>> =
        entity === Dossie ? banco.dossies : banco.documents;
      for (const [id, row] of tabela) {
        const casa =
          typeof criterio === 'string'
            ? id === criterio
            : Object.entries(criterio).every(([campo, valor]) => row[campo] === valor);
        if (casa) tabela.set(id, { ...row, ...data });
      }
    },
    findOne: async (entity: unknown, { where }: { where: { id: string } }) =>
      entity === Dossie
        ? (banco.dossies.get(where.id) ?? null)
        : banco.carregarDocumento(where.id),
    findOneOrFail: async (entity: unknown, { where }: { where: { id: string } }) =>
      entity === Dossie ? banco.dossies.get(where.id) : banco.carregarDocumento(where.id),
  };
  return {
    manager: { existsBy: async () => true },
    transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)),
  };
}

const protocoloRepository: IProtocoloRepository = {
  proximaSequencia: async () => 1,
};

describe('Classe obrigatória no GED e fila Classificar documentos (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let banco: Banco;
  let modoAtual: ModoUso;
  let departamentosDoUsuario: string[];
  let perfilNoDepartamento: readonly PermissaoDoDepartamento[] | undefined;
  let tipoDocumentalId: string;

  function token(role: 'SUPER_ADMIN' | 'ADMIN' | 'VIEWER' = 'ADMIN'): string {
    return `Bearer ${jwtService.sign({ sub: USUARIO, email: 'u@ged.local', role })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  function protocolar(campos: Record<string, string> = {}): request.Test {
    const req = http()
      .post('/documents')
      .set('Authorization', token())
      .attach('arquivo', pdf('conteúdo'), {
        filename: 'contrato.pdf',
        contentType: 'application/pdf',
      });
    const todos = { origem: 'NATO_DIGITAL', tipoDocumentalId, ...campos };
    for (const [nome, valor] of Object.entries(todos)) {
      req.field(nome, valor);
    }
    return req;
  }

  async function classeFolha(codigo: string, departamentoIds: string[] = []): Promise<string> {
    const classe = await banco.classes.create({ codigo, nome: `Classe ${codigo}`, departamentoIds });
    await banco.temporalidades.publish({
      classeId: classe.id,
      prazoCorrente: 2,
      prazoIntermediario: 1,
      unidade: 'ANOS',
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao: 'ELIMINACAO',
      vigenteDesde: '2020-01-01',
      criadoPor: null,
    });
    return classe.id;
  }

  function dossie(overrides: Partial<DossieRow> = {}): DossieRow {
    const row: DossieRow = {
      id: banco.novoId('44444444-4444-4444-8444'),
      nome: 'Processo',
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

  function documento(overrides: Partial<DocumentRow> = {}): DocumentRow {
    const row: DocumentRow = {
      id: banco.novoId('33333333-3333-4333-8333'),
      nome: 'Contrato',
      descricao: null,
      validade: null,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      departamentoId: DEPT,
      classeId: null,
      temporalidadeId: null,
      dossieId: null,
      fase: DOCUMENT_FASE.CORRENTE,
      faseCorrenteDesde: '2020-01-01',
      faseIntermediarioDesde: null,
      numeroProtocolo: '2020/000001',
      hashSha256: null,
      dataDocumento: '2020-01-01',
      origem: null,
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
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-01-01T00:00:00Z'),
      ...overrides,
    };
    banco.documents.set(row.id, row);
    return row;
  }

  beforeEach(async () => {
    banco = new Banco();
    tipoDocumentalId = (await banco.tiposDocumentais.create({ nome: 'Ofício' })).id;
    modoAtual = MODO_USO.GED;
    departamentosDoUsuario = [DEPT];
    perfilNoDepartamento = undefined;

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DossiesController, DocumentsController, ClassificarDocumentosController],
      providers: [
        ClassesService,
        DossiesService,
        DocumentsService,
        UploadDocumentUseCase,
        ClassificarDocumentosService,
        ClassificarEmLoteUseCase,
        TiposDocumentaisService,
        { provide: TIPO_DOCUMENTAL_REPOSITORY, useValue: banco.tiposDocumentais },
        { provide: CLASSE_REPOSITORY, useValue: banco.classes },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: banco.temporalidades },
        { provide: DOSSIE_REPOSITORY, useValue: new InMemoryDossieRepository(banco) },
        { provide: DOCUMENT_REPOSITORY, useValue: fakeDocumentRepository(banco) },
        { provide: PROTOCOLO_REPOSITORY, useValue: protocoloRepository },
        {
          provide: getRepositoryToken(Department),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: DEPT }) },
        },
        {
          provide: ARQUIVO_REPOSITORY,
          useValue: { findById: jest.fn(), findIdsEncerrados: jest.fn().mockResolvedValue([]) },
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
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(DocumentAccessUser),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        { provide: getDataSourceToken(), useValue: fakeDataSource(banco) },
        {
          provide: STORAGE_SERVICE,
          useValue: {
            save: jest.fn(async () => ({ chave: 'chave-nova', tamanho: 8 })),
            delete: jest.fn(),
          },
        },
        {
          provide: ApplyDocumentConfidentialityUseCase,
          useValue: {
            execute: jest.fn(async ({ requestedNivelAcesso }: { requestedNivelAcesso?: string }) => ({
              nivelAcesso: requestedNivelAcesso ?? NIVEL_ACESSO.RESTRITO,
            })),
          },
        },
        { provide: AuditLogsService, useValue: { log: jest.fn().mockResolvedValue(undefined) } },
        {
          provide: USER_PERMISSIONS_SERVICE,
          useValue: {
            hasPermission: jest.fn().mockResolvedValue(true),
          },
        },
        { provide: NivelAcessoCascataService, useValue: { aplicarAoDossie: jest.fn() } },
        {
          provide: ModoUsoService,
          useValue: {
            permite: jest.fn(async (modos: readonly ModoUso[]) => modos.includes(modoAtual)),
          },
        },
        JwtStrategy,
        contaDoTokenEm(() => departamentosDoUsuario, () => perfilNoDepartamento),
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

  describe('Documento em Dossiê', () => {
    it('should return the Classe do Dossiê for a document inside a Dossiê', async () => {
      const classeId = await classeFolha('010');
      const pasta = dossie({ classeId });
      const doc = documento({ dossieId: pasta.id });

      const { body } = await http()
        .get(`/documents/${doc.id}`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          classeId,
          classe: { id: classeId, codigo: '010', nome: 'Classe 010' },
        }),
      );
    });
  });

  describe('Classe obrigatória', () => {
    it('should refuse a Dossiê without Classe in modo GED', async () => {
      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Processo', departamentoId: DEPT })
        .expect(400);

      expect(body.error.message).toBe('No modo GED, o Dossiê precisa de uma Classe');
      expect(banco.dossies.size).toBe(0);
    });

    it('should accept a Dossiê without Classe in modo RED', async () => {
      modoAtual = MODO_USO.RED;

      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Processo', departamentoId: DEPT })
        .expect(201);

      expect(body.data.classeId).toBeNull();
    });

    it('should refuse a Documento avulso without Classe in modo GED', async () => {
      const { body } = await protocolar({ departamentoId: DEPT }).expect(400);

      expect(body.error.message).toBe('No modo GED, o Documento avulso precisa de uma Classe');
      expect(banco.documents.size).toBe(0);
    });

    it('should accept a Documento avulso without Classe in modo RED', async () => {
      modoAtual = MODO_USO.RED;

      const { body } = await protocolar({ departamentoId: DEPT }).expect(201);

      expect(body.data.classeId).toBeNull();
    });

    it('should accept a Documento avulso with Classe in modo GED', async () => {
      const classeId = await classeFolha('020');

      const { body } = await protocolar({ departamentoId: DEPT, classeId }).expect(201);

      expect(body.data.classeId).toBe(classeId);
    });

    it('should accept a Documento without Classe própria inside a Dossiê in modo GED, using the Classe do Dossiê', async () => {
      const classeId = await classeFolha('030');
      const pasta = dossie({ classeId });

      const { body } = await protocolar({ departamentoId: DEPT, dossieId: pasta.id }).expect(201);

      expect(body.data).toEqual(expect.objectContaining({ dossieId: pasta.id, classeId }));
    });
  });

  describe('Fila Classificar documentos', () => {
    function fila(tipo: 'dossies' | 'documentos', role: 'ADMIN' | 'VIEWER' = 'ADMIN'): request.Test {
      return http().get(`/classificar-documentos/${tipo}`).set('Authorization', token(role));
    }

    it('should list the Dossiês and Documentos avulsos without Classe', async () => {
      const classeId = await classeFolha('010');
      const semClasse = dossie({ nome: 'Sem Classe' });
      const classificado = dossie({ nome: 'Classificado', classeId });
      const avulso = documento({ nome: 'Avulso' });
      documento({ nome: 'Classificado', classeId });
      documento({ nome: 'No Dossiê sem Classe', dossieId: semClasse.id });
      documento({ nome: 'No Dossiê classificado', dossieId: classificado.id });

      const { body: dossies } = await fila('dossies').expect(200);
      const { body: documentos } = await fila('documentos').expect(200);

      expect(dossies.data.data.map((d: { id: string }) => d.id)).toEqual([semClasse.id]);
      expect(dossies.data.total).toBe(1);
      expect(documentos.data.data.map((d: { id: string }) => d.id)).toEqual([avulso.id]);
    });

    it('should put a Documento taken out of its Dossiê in modo GED in the fila, without Classe', async () => {
      const classeId = await classeFolha('010');
      const pasta = dossie({ classeId });
      const doc = documento({ dossieId: pasta.id });

      const { body } = await http()
        .patch(`/documents/${doc.id}`)
        .set('Authorization', token())
        .send({ dossieId: null })
        .expect(200);
      expect(body.data).toEqual(
        expect.objectContaining({ dossieId: null, classeId: null, classe: null }),
      );

      const { body: documentos } = await fila('documentos').expect(200);
      expect(documentos.data.data.map((d: { id: string }) => d.id)).toEqual([doc.id]);
    });

    it('should not count prazo nor allow transferring an item in the fila', async () => {
      const semClasse = dossie();
      const avulso = documento();
      const noDossie = documento({ dossieId: semClasse.id });

      for (const doc of [avulso, noDossie]) {
        const { body } = await http()
          .get(`/documents/${doc.id}`)
          .set('Authorization', token())
          .expect(200);
        expect(body.data).toEqual(
          expect.objectContaining({
            classeId: null,
            vencimentoCorrente: null,
            vencimentoIntermediario: null,
            aptoTransferencia: false,
          }),
        );

        await http()
          .patch(`/documents/${doc.id}/transferir`)
          .set('Authorization', token())
          .expect(409);
      }
    });

    it('should classify Dossiês and Documentos in lote', async () => {
      const classeId = await classeFolha('010');
      const pasta = dossie();
      const doc = documento({ dossieId: pasta.id });
      const avulso = documento();
      const versao1 = banco.temporalidades.rows[0]?.id;

      const { body } = await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, dossieIds: [pasta.id], documentIds: [avulso.id] })
        .expect(201);

      expect(body.data).toEqual({ dossiesClassificados: 1, documentosClassificados: 1, itensNaoClassificados: [] });
      const { body: dossies } = await fila('dossies').expect(200);
      const { body: documentos } = await fila('documentos').expect(200);
      expect(dossies.data.total).toBe(0);
      expect(documentos.data.total).toBe(0);

      for (const id of [doc.id, avulso.id]) {
        const { body: lido } = await http()
          .get(`/documents/${id}`)
          .set('Authorization', token())
          .expect(200);
        expect(lido.data).toEqual(
          expect.objectContaining({
            classeId,
            temporalidadeId: versao1,
            vencimentoCorrente: '2022-01-01',
          }),
        );
      }
    });

    it('should adopt the informed departamento for a Documento avulso without departamento', async () => {
      const classeId = await classeFolha('010');
      const semDepartamento = documento({ departamentoId: null, criadoPor: USUARIO });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, documentIds: [semDepartamento.id] })
        .expect(400);

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, documentIds: [semDepartamento.id], departamentoId: DEPT })
        .expect(201);

      expect(banco.documents.get(semDepartamento.id)).toEqual(
        expect.objectContaining({ departamentoId: DEPT, classeId }),
      );
    });

    it('should classify nothing when the Classe is not available for one of the items', async () => {
      const classeId = await classeFolha('010', [DEPT]);
      const doDept = dossie();
      const deOutroDept = dossie({ departamentoId: OUTRO_DEPT });

      const { body } = await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, dossieIds: [doDept.id, deOutroDept.id] })
        .expect(400);

      expect(body.error.message).toBe('A Classe não está disponível para este departamento');
      expect(banco.dossies.get(doDept.id)?.classeId).toBeNull();
    });

    it('should refuse classifying an item that is not in the fila', async () => {
      const classeId = await classeFolha('010');
      const outraClasse = await classeFolha('020');
      const classificado = dossie({ classeId: outraClasse });
      const pasta = dossie({ classeId });
      const noDossie = documento({ dossieId: pasta.id });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, dossieIds: [classificado.id] })
        .expect(409);
      await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, documentIds: [noDossie.id] })
        .expect(409);

      expect(banco.dossies.get(classificado.id)?.classeId).toBe(outraClasse);
    });

    it('should say of every item whether it can be classified, and since when it has no Classe', async () => {
      dossie({ nome: 'aberto' });
      dossie({ nome: 'encerrado', status: 'ENCERRADO' });
      const publico = { nivelAcesso: NIVEL_ACESSO.PUBLICO, departamentoId: null };
      const ontem = new Date(Date.now() - 86_400_000);
      documento({ nome: 'meu', departamentoId: null, criadoPor: USUARIO, createdAt: ontem });
      documento({ nome: 'de outro', ...publico, criadoPor: OUTRO_USUARIO, createdAt: ontem });
      const listar = async (tipo: 'dossies' | 'documentos', role: 'ADMIN' | 'VIEWER') => {
        const { body } = await fila(tipo, role).set(CABECALHO_DEPARTAMENTO_ATIVO, DEPT).expect(200);
        const itens = body.data.data as { nome: string; impedimento: string | null; diasSemClasse: number }[];
        return itens.map(({ nome, impedimento, diasSemClasse }) => [nome, impedimento, diasSemClasse > 0]);
      };

      expect(await listar('documentos', 'VIEWER')).toEqual([
        ['meu', null, true],
        ['de outro', 'SEM_ALCANCE', true],
      ]);
      expect(await listar('documentos', 'ADMIN')).toEqual([
        ['meu', null, true],
        ['de outro', null, true],
      ]);
      expect(await listar('dossies', 'VIEWER')).toEqual([
        ['aberto', null, true],
        ['encerrado', 'DOSSIE_ENCERRADO', true],
      ]);
    });

    it('should classify the others and say which ones were not, and why', async () => {
      const classeId = await classeFolha('010');
      const bom = dossie({ nome: 'Aberto' });
      const alheio = dossie({ nome: 'De outro', departamentoId: OUTRO_DEPT });
      const publico = documento({ departamentoId: OUTRO_DEPT, nivelAcesso: NIVEL_ACESSO.PUBLICO });
      const avulso = documento();

      const { body } = await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, dossieIds: [alheio.id, bom.id], documentIds: [publico.id, avulso.id] })
        .expect(201);

      expect(body.data).toEqual({
        dossiesClassificados: 1,
        documentosClassificados: 1,
        itensNaoClassificados: [
          { tipo: 'dossie', id: alheio.id, motivo: 'Dossiê não encontrado' },
          { tipo: 'documento', id: publico.id, motivo: 'Você não tem permissão para classificar este documento' },
        ],
      });
      expect([bom, alheio].map(({ id }) => banco.dossies.get(id)?.classeId)).toEqual([classeId, null]);
      expect([publico, avulso].map(({ id }) => banco.documents.get(id)?.classeId)).toEqual([null, classeId]);
    });

    it('should list every item of a lote in which none can be classified', async () => {
      const classeId = await classeFolha('010');
      const encerrado = dossie({ nome: 'Encerrado', status: 'ENCERRADO' });
      const classificado = documento({ nome: 'Já tem', classeId });
      const inexistente = '99999999-9999-4999-8999-999999999999';

      const { body } = await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, dossieIds: [encerrado.id], documentIds: [classificado.id, inexistente] })
        .expect(409);

      expect(body.error.message).toBe('3 itens do lote não podem ser classificados');
      expect(body.error.details).toEqual({
        itensNaoClassificados: [
          { tipo: 'dossie', id: encerrado.id, motivo: expect.stringContaining('Dossiê encerrado') },
          { tipo: 'documento', id: classificado.id, motivo: expect.stringContaining('"Já tem"') },
          { tipo: 'documento', id: inexistente, motivo: 'Documento não encontrado' },
        ],
      });
    });

    it('should require at least one item', async () => {
      const classeId = await classeFolha('010');

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token())
        .send({ classeId, dossieIds: [], documentIds: [] })
        .expect(400);
    });

    describe('permissão "classificar" fora da fila', () => {
      // Usuário que edita documentos e gerencia dossiês, mas não classifica.
      beforeEach(() => {
        perfilNoDepartamento = ['VISUALIZAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES'];
      });

      function editar(id: string, corpo: Record<string, unknown>): request.Test {
        return http().patch(`/documents/${id}`).set('Authorization', token('VIEWER')).send(corpo);
      }

      it('should refuse setting the Classe of a Documento with only "Editar"', async () => {
        const classeId = await classeFolha('010');
        const avulso = documento();

        await editar(avulso.id, { classeId }).expect(403);
        expect(banco.documents.get(avulso.id)?.classeId).toBeNull();
      });

      it('should refuse moving a Documento into a Dossiê of another Classe', async () => {
        const classeA = await classeFolha('010');
        const classeB = await classeFolha('020');
        const avulso = documento({
          classeId: classeA,
          temporalidadeId: banco.temporalidades.rows[0]?.id ?? null,
        });
        const pasta = dossie({ classeId: classeB });

        await editar(avulso.id, { dossieId: pasta.id }).expect(403);
        expect(banco.documents.get(avulso.id)?.dossieId).toBeNull();
      });

      it('should refuse taking a Documento out of its Dossiê', async () => {
        const classeId = await classeFolha('010');
        const pasta = dossie({ classeId });
        const doc = documento({
          dossieId: pasta.id,
          temporalidadeId: banco.temporalidades.rows[0]?.id ?? null,
        });

        await editar(doc.id, { dossieId: null }).expect(403);
        expect(banco.documents.get(doc.id)?.dossieId).toBe(pasta.id);
      });

      it('should move the Documento when the user also has "Classificar"', async () => {
        perfilNoDepartamento = ['VISUALIZAR', 'EDITAR_DOCUMENTOS', 'CLASSIFICAR'];
        const classeId = await classeFolha('010');
        const pasta = dossie({ classeId });
        const avulso = documento();

        await editar(avulso.id, { dossieId: pasta.id }).expect(200);
        expect(banco.documents.get(avulso.id)?.dossieId).toBe(pasta.id);
      });

      it('should refuse changing the Classe of a Dossiê with only "Gerenciar Dossiês"', async () => {
        const classeA = await classeFolha('010');
        const classeB = await classeFolha('020');
        const pasta = dossie({ classeId: classeA });

        await http()
          .patch(`/dossies/${pasta.id}`)
          .set('Authorization', token('VIEWER'))
          .send({ classeId: classeB })
          .expect(403);
        expect(banco.dossies.get(pasta.id)?.classeId).toBe(classeA);
      });

      // Decisão: a Classe é obrigatória ao Protocolar no GED; quem protocola classifica o
      // que está criando. A permissão "classificar" vale para itens já existentes.
      it('should still Protocolar with a Classe without "Classificar"', async () => {
        const classeId = await classeFolha('010');

        await http()
          .post('/documents')
          .set('Authorization', token('VIEWER'))
          .attach('arquivo', pdf('conteúdo'), {
            filename: 'contrato.pdf',
            contentType: 'application/pdf',
          })
          .field('origem', 'NATO_DIGITAL')
          .field('tipoDocumentalId', tipoDocumentalId)
          .field('departamentoId', DEPT)
          .field('classeId', classeId)
          .expect(201);
      });
    });

    it('should be controlled by the permissão "classificar"', async () => {
      const classeId = await classeFolha('010');
      const pasta = dossie();
      perfilNoDepartamento = ['VISUALIZAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES'];

      await fila('dossies', 'VIEWER').expect(403);
      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, dossieIds: [pasta.id] })
        .expect(403);

      perfilNoDepartamento = ['VISUALIZAR', 'CLASSIFICAR'];
      await fila('dossies', 'VIEWER').expect(200);
      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, dossieIds: [pasta.id] })
        .expect(201);
    });

    it('should only list items in the departamentos of a non-privileged user', async () => {
      const meu = dossie();
      dossie({ departamentoId: OUTRO_DEPT });
      const meuDoc = documento();
      documento({ departamentoId: OUTRO_DEPT });

      const { body: dossies } = await fila('dossies', 'VIEWER').expect(200);
      const { body: documentos } = await fila('documentos', 'VIEWER').expect(200);

      expect(dossies.data.data.map((d: { id: string }) => d.id)).toEqual([meu.id]);
      expect(documentos.data.data.map((d: { id: string }) => d.id)).toEqual([meuDoc.id]);
    });

    it.each([
      ['SUPER_ADMIN', [], ['do departamento', 'sem depto de outro', 'sem depto do usuário']],
      ['ADMIN', [], ['do departamento', 'sem depto de outro', 'sem depto do usuário']],
      ['VIEWER', [DEPT], ['do departamento', 'sem depto do usuário']],
    ] as const)(
      'should include, when asked to, the documents without departamento that %s (departamentos: %j) can see',
      async (role, departamentos, esperado) => {
        departamentosDoUsuario = [...departamentos];
        documento({ nome: 'do departamento' });
        documento({ nome: 'de outro departamento', departamentoId: OUTRO_DEPT });
        documento({ nome: 'sem depto do usuário', departamentoId: null, criadoPor: USUARIO });
        documento({ nome: 'sem depto de outro', departamentoId: null, criadoPor: OUTRO_USUARIO });

        const fila = async (query: string) => {
          const res = await http()
            .get(`/classificar-documentos/documentos?departamentoId=${DEPT}${query}`)
            .set('Authorization', token(role))
            .expect(200);
          return res.body.data as { data: { nome: string }[]; total: number };
        };

        const { data, total } = await fila('&incluirSemDepartamento=true');
        expect(data.map((d) => d.nome).sort()).toEqual(esperado);
        expect(total).toBe(esperado.length);

        const padrao = await fila('');
        expect(padrao.data.map((d) => d.nome)).toEqual(
          esperado.filter((nome) => nome === 'do departamento'),
        );
      },
    );

    it('should be closed to who classifies nowhere', async () => {
      departamentosDoUsuario = [];
      await fila('dossies', 'VIEWER').expect(403);
      await fila('documentos', 'VIEWER').expect(403);
    });

    it('should list what the person sees and cannot classify, with the reason', async () => {
      documento({ nome: 'do departamento' });
      documento({ nome: 'público de outro', departamentoId: OUTRO_DEPT, nivelAcesso: NIVEL_ACESSO.PUBLICO });
      documento({ nome: 'sigiloso', nivelAcesso: NIVEL_ACESSO.SIGILOSO });

      const { body } = await fila('documentos', 'VIEWER').expect(200);

      const itens = body.data.data as { nome: string; impedimento: string | null }[];
      expect(itens.map(({ nome, impedimento }) => [nome, impedimento])).toEqual([
        ['do departamento', null],
        ['público de outro', 'SEM_PERMISSAO'],
      ]);
    });

    it('should show of another departamento what the whole queue shows of it, with the reason', async () => {
      documento({ nome: 'do departamento' });
      documento({ nome: 'público de outro', departamentoId: OUTRO_DEPT, nivelAcesso: NIVEL_ACESSO.PUBLICO });
      documento({ nome: 'restrito de outro', departamentoId: OUTRO_DEPT });
      dossie({ departamentoId: OUTRO_DEPT });
      const deOutro = async (tipo: 'dossies' | 'documentos') => {
        const { body } = await http()
          .get(`/classificar-documentos/${tipo}?departamentoId=${OUTRO_DEPT}`)
          .set('Authorization', token('VIEWER'))
          .expect(200);
        return body.data as { data: { nome: string; impedimento: string | null }[]; total: number };
      };

      const { data, total } = await deOutro('documentos');
      expect(data.map(({ nome, impedimento }) => [nome, impedimento])).toEqual([['público de outro', 'SEM_PERMISSAO']]);
      expect(total).toBe(1);
      expect((await deOutro('dossies')).total).toBe(0);
    });

    it('should refuse incluirSemDepartamento for Dossiês, or one that is not a boolean', async () => {
      for (const rota of ['dossies?incluirSemDepartamento=true', 'documentos?incluirSemDepartamento=talvez']) {
        await http()
          .get(`/classificar-documentos/${rota}`)
          .set('Authorization', token())
          .expect(400);
      }
    });

    it('should not classify an item outside the scope of a non-privileged user', async () => {
      const classeId = await classeFolha('010');
      const alheio = dossie({ departamentoId: OUTRO_DEPT });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, dossieIds: [alheio.id] })
        .expect(404);
    });

    it.each([
      ['a Público document of another departamento', { departamentoId: OUTRO_DEPT }],
      ['a Público document without departamento created by someone else', { departamentoId: null, criadoPor: 'outro-usuario' }],
    ])('should not classify %s, even though it is visible', async (_caso, overrides) => {
      const classeId = await classeFolha('010');
      const visivel = documento({ nivelAcesso: NIVEL_ACESSO.PUBLICO, ...overrides });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, documentIds: [visivel.id], departamentoId: DEPT })
        .expect(403);

      expect(banco.documents.get(visivel.id)?.classeId).toBeNull();
    });

    it('should not classify a Sigiloso document of the user departamento without a grant', async () => {
      const classeId = await classeFolha('010');
      const sigiloso = documento({ nivelAcesso: NIVEL_ACESSO.SIGILOSO });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .send({ classeId, documentIds: [sigiloso.id] })
        .expect(404);

      expect(banco.documents.get(sigiloso.id)?.classeId).toBeNull();
    });

    it('should answer for an item the user cannot read exactly as for one that does not exist', async () => {
      const classeId = await classeFolha('010');
      const meu = dossie({ nome: 'Meu encerrado', status: 'ENCERRADO' });
      const pasta = dossie({ nome: 'Pasta oculta', status: 'ENCERRADO', departamentoId: OUTRO_DEPT });
      const sigiloso = documento({ nome: 'Sigiloso oculto', nivelAcesso: NIVEL_ACESSO.SIGILOSO });
      const inexistente = '99999999-9999-4999-8999-999999999999';
      // `legivel`: o lote também leva um item que o usuário lê, e que é recusado por outro motivo.
      const recusa = async (dossieId: string, documentId: string, legivel: boolean) => {
        const { status, body } = await http()
          .post('/classificar-documentos')
          .set('Authorization', token('VIEWER'))
          .send({ classeId, dossieIds: [dossieId, ...(legivel ? [meu.id] : [])], documentIds: [documentId] });
        const semIds = JSON.stringify(body.error).replaceAll(dossieId, 'D').replaceAll(documentId, 'd');
        return { status, erro: semIds };
      };

      for (const legivel of [false, true]) {
        const oculto = await recusa(pasta.id, sigiloso.id, legivel);
        expect(oculto).toEqual(await recusa(inexistente, inexistente.replace('9', '8'), legivel));
        expect(oculto.status).toBe(legivel ? 409 : 404);
        expect(oculto.erro).not.toContain('ocult');
      }
    });

    it('should classify a document without departamento created by the user', async () => {
      const classeId = await classeFolha('010');
      const meu = documento({ departamentoId: null, criadoPor: USUARIO });

      await http()
        .post('/classificar-documentos')
        .set('Authorization', token('VIEWER'))
        .set(CABECALHO_DEPARTAMENTO_ATIVO, DEPT)
        .send({ classeId, documentIds: [meu.id], departamentoId: DEPT })
        .expect(201);

      expect(banco.documents.get(meu.id)?.classeId).toBe(classeId);
    });

    it.each([
      ['"Editar" through the active departamento', ['VISUALIZAR', 'CLASSIFICAR', 'PROTOCOLAR'], DEPT],
      ['the active departamento', ['VISUALIZAR', 'CLASSIFICAR', 'EDITAR_DOCUMENTOS', 'PROTOCOLAR'], null],
      ['"Protocolar" in the departamento it goes to', ['VISUALIZAR', 'CLASSIFICAR', 'EDITAR_DOCUMENTOS'], DEPT],
    ] as const)('should not give a Documento its departamento without %s', async (_caso, perfil, ativo) => {
      perfilNoDepartamento = perfil;
      const classeId = await classeFolha('010');
      const meu = documento({ departamentoId: null, criadoPor: USUARIO });
      const comAtivo = (pedido: request.Test) => (ativo ? pedido.set(CABECALHO_DEPARTAMENTO_ATIVO, ativo) : pedido);

      const { body } = await comAtivo(
        http()
          .get(`/classificar-documentos/documentos?departamentoId=${DEPT}&incluirSemDepartamento=true`)
          .set('Authorization', token('VIEWER')),
      ).expect(200);
      expect(body.data.data[0].impedimento).toBe('SEM_ALCANCE');
      await comAtivo(http().post('/classificar-documentos'))
        .set('Authorization', token('VIEWER'))
        .send({ classeId, documentIds: [meu.id], departamentoId: DEPT })
        .expect(403);

      expect(banco.documents.get(meu.id)).toMatchObject({ classeId: null, departamentoId: null });
    });

    it('should be refused in modo RED', async () => {
      modoAtual = MODO_USO.RED;

      await fila('dossies').expect(403);
      await fila('documentos').expect(403);
    });
  });
});
