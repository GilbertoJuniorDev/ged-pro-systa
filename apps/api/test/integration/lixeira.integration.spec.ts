import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  type Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DOCUMENT_FASE,
  Dossie,
  MODO_USO,
  NIVEL_ACESSO,
} from '@ged/database';
import type { ModoUso } from '@ged/database';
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
import { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type {
  DocumentQueryFilter,
  IDocumentRepository,
  UpdateDocumentData,
} from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { podeAlterarDocumento } from '@/modules/documents/access-scope';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const OUTRO_DOC_ID = '33333333-3333-4333-8333-000000000002';

type DocumentRow = Omit<
  Document,
  'departamento' | 'classe' | 'temporalidade' | 'dossie' | 'faseDesde' | 'dataDocumento'
> & {
  faseDesde: Date | string;
  dataDocumento: Date | string;
};

function carregar(rows: Map<string, DocumentRow>, id: string): Document | null {
  const row = rows.get(id);
  return row ? ({ ...row, classe: null, temporalidade: null } as unknown as Document) : null;
}

// Fake do repositório: espelha o contrato de DocumentQueryFilter.lixeira (fora da Lixeira por
// padrão; só a Lixeira quando `lixeira: true`) e de somenteAlteraveis (escopo de escrita).
// `aoLer` simula a purga, ou outra requisição, agindo logo depois de esta carregar o documento.
function fakeDocumentRepository(
  rows: Map<string, DocumentRow>,
  aoLer: { fn: (() => void) | null },
): IDocumentRepository {
  return {
    count: jest.fn(),
    findAll: async (filter: DocumentQueryFilter) => {
      const docs = [...rows.keys()]
        .map((id) => carregar(rows, id))
        .filter((d): d is Document => d !== null)
        .filter((d) => (filter.lixeira === true ? d.excluidoEm !== null : d.excluidoEm === null))
        .filter(
          (d) =>
            filter.somenteAlteraveis !== true ||
            filter.accessScope == null ||
            podeAlterarDocumento(d, filter.accessScope),
        );
      return { data: docs, total: docs.length, page: 1, limit: 20 };
    },
    findById: async (id: string) => {
      const loaded = carregar(rows, id);
      const hook = aoLer.fn;
      aoLer.fn = null;
      hook?.();
      return loaded;
    },
    create: jest.fn(),
    update: async (id: string, data: UpdateDocumentData) => {
      const current = rows.get(id);
      if (!current) throw new Error('not found');
      rows.set(id, { ...current, ...data });
      const loaded = carregar(rows, id);
      if (!loaded) throw new Error('not found');
      return loaded;
    },
    restaurarDaLixeira: async (id: string) => {
      const current = rows.get(id);
      if (!current || current.excluidoEm === null) return null;
      rows.set(id, { ...current, excluidoEm: null, motivoExclusao: null, excluidoPor: null });
      return carregar(rows, id);
    },
    findExpiradosNaLixeira: async () => [],
    apagarSeExpirado: async () => false,
    findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
    atualizarSePedidoPendente: jest.fn(),
  };
}

describe('Lixeira (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let rows: Map<string, DocumentRow>;
  let aoLer: { fn: (() => void) | null };
  let modoAtual: ModoUso;
  let auditLog: jest.Mock;
  let storageDelete: jest.Mock;

  function token(): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local', role: 'ADMIN' })}`;
  }

  // VIEWER com as permissões, mas sem departamento: não enxerga documento Restrito.
  function tokenViewerSemAcesso(): string {
    return `Bearer ${jwtService.sign({ sub: 'viewer-uuid', email: 'v@ged.local', role: 'VIEWER' })}`;
  }

  // VIEWER do departamento do documento: pode alterar.
  function tokenViewerDoDept(): string {
    return `Bearer ${jwtService.sign({ sub: 'viewer-do-dept', email: 'd@ged.local', role: 'VIEWER' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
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
    rows.set(row.id, row);
    return row;
  }

  function naLixeira(overrides: Partial<DocumentRow> = {}): DocumentRow {
    return documento({
      excluidoEm: new Date('2026-12-01T12:00:00Z'),
      motivoExclusao: 'Protocolado em duplicidade',
      excluidoPor: 'user-uuid-1',
      ...overrides,
    });
  }

  beforeEach(async () => {
    rows = new Map();
    aoLer = { fn: null };
    modoAtual = MODO_USO.RED;
    auditLog = jest.fn().mockResolvedValue(undefined);
    storageDelete = jest.fn().mockResolvedValue(undefined);

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DocumentsController],
      providers: [
        DocumentsService,
        { provide: ClassesService, useValue: {} },
        { provide: DOCUMENT_REPOSITORY, useValue: fakeDocumentRepository(rows, aoLer) },
        { provide: getRepositoryToken(Dossie), useValue: { findOne: jest.fn() } },
        {
          provide: getRepositoryToken(DocumentAccessDepartment),
          useValue: {
            find: jest.fn().mockResolvedValue([]),
            exists: jest.fn().mockResolvedValue(false),
          },
        },
        {
          provide: getRepositoryToken(DocumentAccessUser),
          useValue: { find: jest.fn().mockResolvedValue([]), exists: jest.fn().mockResolvedValue(false) },
        },
        { provide: getDataSourceToken(), useValue: { transaction: jest.fn() } },
        {
          provide: STORAGE_SERVICE,
          useValue: { delete: storageDelete, getStream: jest.fn().mockResolvedValue(null) },
        },
        { provide: UploadDocumentUseCase, useValue: { execute: jest.fn() } },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: { execute: jest.fn() } },
        { provide: AuditLogsService, useValue: { log: auditLog } },
        {
          provide: USER_PERMISSIONS_SERVICE,
          useValue: { hasPermission: jest.fn().mockResolvedValue(true) },
        },
        {
          provide: UserDepartmentsService,
          useValue: {
            findByUserId: (userId: string) =>
              Promise.resolve(userId === 'viewer-do-dept' ? [{ departamentoId: DEPT }] : []),
          },
        },
        {
          provide: ModoUsoService,
          useValue: {
            permite: (modos: readonly ModoUso[]) => Promise.resolve(modos.includes(modoAtual)),
          },
        },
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

  describe('DELETE /documents/:id (excluir → Lixeira)', () => {
    it('should send the document to the Lixeira with motivo, keeping row and Conteúdo, and audit it', async () => {
      documento();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: 'Protocolado em duplicidade' })
        .expect(204);

      await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(404);
      const { body } = await http().get('/documents/lixeira').set('Authorization', token()).expect(200);
      expect(body.data.data).toEqual([
        expect.objectContaining({
          id: DOC_ID,
          nome: 'Contrato',
          motivoExclusao: 'Protocolado em duplicidade',
          excluidoPor: 'user-uuid-1',
        }),
      ]);
      expect(storageDelete).not.toHaveBeenCalled();
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'EXCLUIR_DOCUMENTO',
          usuarioId: 'user-uuid-1',
          entidadeId: DOC_ID,
          dadosNovos: expect.objectContaining({ motivoExclusao: 'Protocolado em duplicidade' }),
        }),
      );
    });

    it('should require a motivo', async () => {
      documento();

      await http().delete(`/documents/${DOC_ID}`).set('Authorization', token()).send({}).expect(400);
      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: '   ' })
        .expect(400);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should refuse direct exclusão in modo GED', async () => {
      modoAtual = MODO_USO.GED;
      documento();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: 'Erro' })
        .expect(403);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should answer 404 to a user who cannot see the document', async () => {
      documento();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ motivo: 'Erro' })
        .expect(404);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should answer 404 to a user of another departamento, even for a Público document', async () => {
      documento({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ motivo: 'Erro' })
        .expect(404);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should let a user of the document departamento exclude it', async () => {
      documento();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerDoDept())
        .send({ motivo: 'Erro' })
        .expect(204);

      expect(rows.get(DOC_ID)?.excluidoPor).toBe('viewer-do-dept');
    });

    it('should answer 404 for a document already in the Lixeira', async () => {
      naLixeira();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: 'De novo' })
        .expect(404);
    });
  });

  describe('Documento na Lixeira fica fora das leituras', () => {
    it('should leave it out of GET /documents and refuse download and edit', async () => {
      naLixeira();
      documento({ id: OUTRO_DOC_ID, numeroProtocolo: '2020/000002' });

      const { body } = await http().get('/documents').set('Authorization', token()).expect(200);
      expect(body.data.data.map((d: { id: string }) => d.id)).toEqual([OUTRO_DOC_ID]);

      await http().get(`/documents/${DOC_ID}/download`).set('Authorization', token()).expect(404);
      await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ nome: 'Novo nome' })
        .expect(404);
    });
  });

  describe('PATCH /documents/:id (escopo de escrita)', () => {
    it('should answer 404 to a user who cannot see the document', async () => {
      documento();

      await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ nome: 'Invadido' })
        .expect(404);

      expect(rows.get(DOC_ID)?.nome).toBe('Contrato');
    });

    it('should answer 404 to a user of another departamento, even for a Público document', async () => {
      documento({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ nome: 'Invadido' })
        .expect(404);

      expect(rows.get(DOC_ID)?.nome).toBe('Contrato');
    });
  });

  describe('Sigiloso sem grant', () => {
    it('should hide a Sigiloso document from a user of its departamento without grant (404 on edit and exclusão)', async () => {
      documento({ nivelAcesso: NIVEL_ACESSO.SIGILOSO });

      await http()
        .patch(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerDoDept())
        .send({ nome: 'Invadido' })
        .expect(404);
      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', tokenViewerDoDept())
        .send({ motivo: 'Erro' })
        .expect(404);

      expect(rows.get(DOC_ID)).toEqual(
        expect.objectContaining({ nome: 'Contrato', excluidoEm: null }),
      );
    });

    it('should not let a user of its departamento without grant restore a Sigiloso document', async () => {
      naLixeira({ nivelAcesso: NIVEL_ACESSO.SIGILOSO });

      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenViewerDoDept())
        .expect(404);

      expect(rows.get(DOC_ID)?.excluidoEm).not.toBeNull();
    });
  });

  describe('GET /documents/lixeira', () => {
    it('should list only excluded documents with motivo, autor and data da purga (30 dias)', async () => {
      naLixeira();
      documento({ id: OUTRO_DOC_ID, numeroProtocolo: '2020/000002' });

      const { body } = await http().get('/documents/lixeira').set('Authorization', token()).expect(200);

      expect(body.data.data).toEqual([
        {
          id: DOC_ID,
          nome: 'Contrato',
          numeroProtocolo: '2020/000001',
          arquivoNome: 'contrato.pdf',
          departamentoId: DEPT,
          nivelAcesso: NIVEL_ACESSO.RESTRITO,
          excluidoEm: '2026-12-01T12:00:00.000Z',
          motivoExclusao: 'Protocolado em duplicidade',
          excluidoPor: 'user-uuid-1',
          purgaEm: '2026-12-31T12:00:00.000Z',
        },
      ]);
    });
  });

  describe('GET /documents/lixeira (escopo de escrita)', () => {
    it('should not list a Público document of another departamento, which the user cannot restore', async () => {
      naLixeira({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      const { body } = await http()
        .get('/documents/lixeira')
        .set('Authorization', tokenViewerSemAcesso())
        .expect(200);

      expect(body.data.data).toEqual([]);
    });

    it('should list it to a user of the document departamento', async () => {
      naLixeira({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      const { body } = await http()
        .get('/documents/lixeira')
        .set('Authorization', tokenViewerDoDept())
        .expect(200);

      expect(body.data.data.map((d: { id: string }) => d.id)).toEqual([DOC_ID]);
    });
  });

  describe('POST /documents/:id/restaurar', () => {
    it('should bring the document back and audit the restauração', async () => {
      naLixeira();

      const { body } = await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(expect.objectContaining({ id: DOC_ID, nome: 'Contrato' }));
      await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      const lixeira = await http().get('/documents/lixeira').set('Authorization', token()).expect(200);
      expect(lixeira.body.data.data).toEqual([]);
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'RESTAURAR_DOCUMENTO',
          usuarioId: 'user-uuid-1',
          entidadeId: DOC_ID,
          dadosAnteriores: expect.objectContaining({ motivoExclusao: 'Protocolado em duplicidade' }),
        }),
      );
    });

    it('should also restore in modo GED', async () => {
      modoAtual = MODO_USO.GED;
      naLixeira();

      await http().post(`/documents/${DOC_ID}/restaurar`).set('Authorization', token()).expect(200);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should answer 404 for a document that is not in the Lixeira', async () => {
      documento();

      await http().post(`/documents/${DOC_ID}/restaurar`).set('Authorization', token()).expect(404);
    });

    it.each([
      ['purged', () => rows.delete(DOC_ID)],
      ['restored by someone else', () => documento()],
    ])(
      'should answer 404, without auditing, when the document is %s before the restauração is saved',
      async (_caso, outraAcao) => {
        naLixeira();
        aoLer.fn = outraAcao;

        const { body } = await http()
          .post(`/documents/${DOC_ID}/restaurar`)
          .set('Authorization', token())
          .expect(404);

        expect(body.error.message).toBe('Documento não encontrado na Lixeira');
        expect(auditLog).not.toHaveBeenCalled();
      },
    );

    it('should answer 404 for a document already purged', async () => {
      const { body } = await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', token())
        .expect(404);

      expect(body.error.message).toBe('Documento não encontrado na Lixeira');
    });

    it('should answer 404 outside the read or the write scope', async () => {
      naLixeira();
      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);

      naLixeira({ nivelAcesso: NIVEL_ACESSO.PUBLICO });
      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);

      expect(rows.get(DOC_ID)?.excluidoEm).not.toBeNull();
    });
  });
});
