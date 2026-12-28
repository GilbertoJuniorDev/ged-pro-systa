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
  NIVEL_ACESSO,
} from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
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
import type { IDocumentRepository } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { InMemoryClasseRepository, InMemoryTemporalidadeRepository } from '../fakes/classes.fakes';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const OUTRO_DEPT = '22222222-2222-4222-8222-222222222222';
const DOC_ID = '33333333-3333-4333-8333-333333333333';

type DossieRow = Omit<Dossie, 'departamento' | 'arquivo' | 'classe' | 'temporalidade'>;
type DocumentRow = Pick<
  Document,
  | 'id'
  | 'nome'
  | 'descricao'
  | 'validade'
  | 'nivelAcesso'
  | 'departamentoId'
  | 'classeId'
  | 'temporalidadeId'
  | 'dossieId'
  | 'fase'
  | 'arquivoNome'
  | 'arquivoChave'
  | 'arquivoMimeType'
  | 'arquivoTamanho'
  | 'isActive'
  | 'destaque'
  | 'exigeCadastro'
  | 'criadoPor'
  | 'excluidoEm'
  | 'motivoExclusao'
  | 'excluidoPor'
  | 'createdAt'
  | 'updatedAt'
  | 'numeroProtocolo'
  | 'hashSha256'
  | 'origem'
  | 'interessadoNome'
  | 'interessadoDocumento'
> & { faseDesde: string; dataDocumento: string };

// Fakes em memória: o teste observa o comportamento pela API HTTP, não pelas chamadas.
class Banco {
  readonly classes = new InMemoryClasseRepository();
  readonly temporalidades = new InMemoryTemporalidadeRepository();
  readonly dossies = new Map<string, DossieRow>();
  readonly documents = new Map<string, DocumentRow>();

  // Documento com as relações que o repositório real carrega (Classe, Temporalidade e Dossiê).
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
    return { ...row, classe, temporalidade, dossie } as unknown as Document;
  }
}

class InMemoryDossieRepository implements IDossieRepository {
  private seq = 0;

  constructor(private readonly banco: Banco) {}

  async findAll(filter: DossieQueryFilter): Promise<{ data: Dossie[]; total: number; page: number; limit: number }> {
    const data = [...this.banco.dossies.values()].filter(
      (d) =>
        (!filter.status || d.status === filter.status) && (!filter.comClasse || d.classeId !== null),
    ) as Dossie[];
    return { data, total: data.length, page: 1, limit: 20 };
  }

  async count(filter: DossieQueryFilter): Promise<number> {
    return (await this.findAll(filter)).total;
  }

  async findById(id: string): Promise<Dossie | null> {
    return (this.banco.dossies.get(id) as Dossie | undefined) ?? null;
  }

  async create(data: CreateDossieData): Promise<Dossie> {
    this.seq += 1;
    const row: DossieRow = {
      id: `44444444-4444-4444-8444-${String(this.seq).padStart(12, '0')}`,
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
      (d) => d.dossieId === id && d.fase !== DOCUMENT_FASE.CORRENTE,
    );
  }

  async encerrar(): Promise<Dossie> {
    throw new Error('not used');
  }

  async reabrir(): Promise<Dossie> {
    throw new Error('not used');
  }

  async reclassificar(id: string, classeId: string, temporalidadeId: string | null): Promise<void> {
    await this.update(id, {});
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
    findAll: jest.fn(),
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

// EntityManager mínimo para o update transacional do DocumentsService.
function fakeDataSource(banco: Banco): { transaction: jest.Mock } {
  const manager = {
    update: async (_entity: unknown, id: string, data: Partial<DocumentRow>) => {
      const current = banco.documents.get(id);
      if (current) banco.documents.set(id, { ...current, ...data });
    },
    findOneOrFail: async (_entity: unknown, { where }: { where: { id: string } }) =>
      banco.carregarDocumento(where.id),
  };
  return { transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)) };
}

describe('Classe em Documentos e Dossiês (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let banco: Banco;

  function token(): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local', role: 'ADMIN' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function classeFolha(
    codigo: string,
    temporalidade?: { prazoCorrente: number; unidade: 'MESES' | 'ANOS' },
    departamentoIds: string[] = [],
  ): Promise<string> {
    const classe = await banco.classes.create({ codigo, nome: `Classe ${codigo}`, departamentoIds });
    if (temporalidade) {
      await publicar(classe.id, temporalidade);
    }
    return classe.id;
  }

  async function publicar(
    classeId: string,
    t: { prazoCorrente: number; unidade: 'MESES' | 'ANOS' },
  ): Promise<string> {
    const row = await banco.temporalidades.publish({
      classeId,
      prazoCorrente: t.prazoCorrente,
      prazoIntermediario: 1,
      unidade: t.unidade,
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao: 'ELIMINACAO',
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
      departamentoId: DEPT,
      classeId: null,
      temporalidadeId: null,
      dossieId: null,
      fase: DOCUMENT_FASE.CORRENTE,
      faseDesde: '2020-01-01',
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
        { provide: AuditLogsService, useValue: { log: jest.fn().mockResolvedValue(undefined) } },
        { provide: USER_PERMISSIONS_SERVICE, useValue: { hasPermission: jest.fn() } },
        { provide: UserDepartmentsService, useValue: { findByUserId: jest.fn() } },
        { provide: NivelAcessoCascataService, useValue: { aplicarAoDossie: jest.fn() } },
        { provide: ModoUsoService, useValue: { permite: jest.fn().mockResolvedValue(true) } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        RolesGuard,
        PermissionsGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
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

  describe('Dossiê', () => {
    it('should create a Dossiê in a Classe folha and return the Classe', async () => {
      const classeId = await classeFolha('010.1', { prazoCorrente: 1, unidade: 'ANOS' });

      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Contratos 2026', departamentoId: DEPT, classeId })
        .expect(201);

      // A versão da Temporalidade só é fixada no Dossiê no encerramento.
      expect(body.data).toEqual(
        expect.objectContaining({ classeId, temporalidadeId: null, departamentoId: DEPT }),
      );
    });

    it('should give general totals and whether Classe is used, refusing page and invalid filters', async () => {
      const classeId = await classeFolha('010.1');
      for (const nome of ['Um', 'Dois']) {
        await http().post('/dossies').set('Authorization', token()).send({ nome, departamentoId: DEPT, classeId }).expect(201);
      }
      const totais = (query = '') =>
        http().get(`/dossies/indicadores${query}`).set('Authorization', token());

      expect((await totais().expect(200)).body.data).toEqual({
        total: 2, abertos: 2, encerrados: 0, usaClasse: true,
      });
      await totais('?page=2').expect(400);
      await totais('?status=ATIVO').expect(400);
    });

    it('should refuse a Classe that is not folha', async () => {
      const mae = await banco.classes.create({ codigo: '010', nome: 'Mãe' });
      await banco.classes.create({ codigo: '010.1', nome: 'Filha', classeMaeId: mae.id });

      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Contratos', departamentoId: DEPT, classeId: mae.id })
        .expect(400);

      expect(body.error.message).toBe('Só Classe folha recebe Dossiês e Documentos');
    });

    it('should refuse a Classe restricted to another departamento', async () => {
      const classeId = await classeFolha('020', undefined, [OUTRO_DEPT]);

      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Contratos', departamentoId: DEPT, classeId })
        .expect(400);

      expect(body.error.message).toBe('A Classe não está disponível para este departamento');
    });

    it('should register the Interessado of the Dossiê, keeping only the digits of the CPF/CNPJ', async () => {
      const { body } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({
          nome: 'Processo 123',
          departamentoId: DEPT,
          interessadoNome: 'Empresa Ltda',
          interessadoDocumento: '11.222.333/0001-81',
        })
        .expect(201);

      expect(body.data).toEqual(
        expect.objectContaining({
          interessadoNome: 'Empresa Ltda',
          interessadoDocumento: '11222333000181',
        }),
      );
    });

    it('should change and clear the Interessado of the Dossiê', async () => {
      const { body: criado } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Processo 123', departamentoId: DEPT, interessadoNome: 'Maria' })
        .expect(201);

      const { body: alterado } = await http()
        .patch(`/dossies/${criado.data.id}`)
        .set('Authorization', token())
        .send({ interessadoNome: 'Maria da Silva', interessadoDocumento: '529.982.247-25' })
        .expect(200);
      expect(alterado.data).toEqual(
        expect.objectContaining({ interessadoNome: 'Maria da Silva', interessadoDocumento: '52998224725' }),
      );

      const { body: limpo } = await http()
        .patch(`/dossies/${criado.data.id}`)
        .set('Authorization', token())
        .send({ interessadoNome: null, interessadoDocumento: null })
        .expect(200);
      expect(limpo.data).toEqual(
        expect.objectContaining({ interessadoNome: null, interessadoDocumento: null }),
      );
    });

    it.each([
      ['an invalid CPF/CNPJ', { interessadoNome: 'Maria', interessadoDocumento: '111.111.111-11' }],
      ['a CPF/CNPJ without the nome do Interessado', { interessadoDocumento: '529.982.247-25' }],
    ])('should refuse a Dossiê with %s', async (_caso, interessado) => {
      await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Processo 123', departamentoId: DEPT, ...interessado })
        .expect(400);
    });

    it('should fix the vigente Temporalidade of the new Classe on the documents when the Dossiê is reclassified', async () => {
      const classeId = await classeFolha('030', { prazoCorrente: 3, unidade: 'ANOS' });
      const { body: criado } = await http()
        .post('/dossies')
        .set('Authorization', token())
        .send({ nome: 'Sem Classe', departamentoId: DEPT })
        .expect(201);
      documento({ dossieId: criado.data.id });

      const { body } = await http()
        .patch(`/dossies/${criado.data.id}`)
        .set('Authorization', token())
        .send({ classeId })
        .expect(200);
      expect(body.data.classeId).toBe(classeId);

      const { body: doc } = await http()
        .get(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .expect(200);
      // Documento em Dossiê não tem Classe própria: a resposta traz a Classe do Dossiê.
      expect(doc.data).toEqual(
        expect.objectContaining({
          classeId,
          temporalidadeVersao: 1,
          vencimentoCorrente: '2023-01-01',
          aptoTransferencia: true,
        }),
      );
    });
  });

  describe('Documento', () => {
    it('should return the Classe and compute vencimentos from the versão fixada, even after a new versão is published', async () => {
      const classeId = await classeFolha('040', { prazoCorrente: 2, unidade: 'ANOS' });
      const v1 = banco.temporalidades.rows[0]?.id ?? null;
      documento({ classeId, temporalidadeId: v1 });
      await publicar(classeId, { prazoCorrente: 50, unidade: 'ANOS' });

      const { body } = await http()
        .get(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          classeId,
          classe: { id: classeId, codigo: '040', nome: 'Classe 040' },
          temporalidadeId: v1,
          temporalidadeVersao: 1,
          vencimentoCorrente: '2022-01-01',
          aptoTransferencia: true,
        }),
      );
    });

    it('should classify a documento avulso, fixing the vigente versão', async () => {
      const classeId = await classeFolha('050', { prazoCorrente: 6, unidade: 'MESES' });
      await publicar(classeId, { prazoCorrente: 1, unidade: 'ANOS' });
      documento();

      const { body } = await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ classeId })
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          classeId,
          temporalidadeVersao: 2,
          vencimentoCorrente: '2021-01-01',
        }),
      );
    });

    it('should leave a document without Temporalidade na fila (no vencimentos)', async () => {
      documento();

      const { body } = await http()
        .get(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({
          classeId: null,
          classe: null,
          temporalidadeId: null,
          vencimentoCorrente: null,
          aptoTransferencia: false,
        }),
      );
    });
  });
});
