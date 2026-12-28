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
// `aoLer` simula outra requisição que altera o documento logo depois desta o carregar
// (corrida entre decisões sobre o mesmo pedido).
function fakeDocumentRepository(
  rows: Map<string, DocumentRow>,
  aoLer: { fn: ((id: string) => void) | null },
): IDocumentRepository {
  return {
    count: jest.fn(),
    findAll: async (filter: DocumentQueryFilter) => {
      const docs = [...rows.keys()]
        .map((id) => carregar(rows, id))
        .filter((d): d is Document => d !== null)
        .filter((d) => (filter.lixeira === true ? d.excluidoEm !== null : d.excluidoEm === null))
        .filter((d) => filter.exclusaoPendente !== true || d.exclusaoSolicitadaEm !== null)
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
      hook?.(id);
      return loaded;
    },
    findNomes: async () => ({ departamentoNome: null, protocoladoPor: null }),
    atualizarSePedidoPendente: async (id, pedido, data) => {
      const current = rows.get(id);
      if (
        !current ||
        current.excluidoEm !== null ||
        current.exclusaoSolicitadaEm === null ||
        new Date(current.exclusaoSolicitadaEm).getTime() !== pedido.solicitadaEm.getTime() ||
        current.exclusaoSolicitadaPor !== pedido.solicitadaPor
      ) {
        return null;
      }
      rows.set(id, { ...current, ...data });
      return carregar(rows, id);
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
  };
}

describe('Exclusão pendente (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let rows: Map<string, DocumentRow>;
  let aoLer: { fn: ((id: string) => void) | null };
  let modoAtual: ModoUso;
  let auditLog: jest.Mock;
  let storageDelete: jest.Mock;
  // Permissões negadas por usuário (VIEWER passa pelo PermissionsGuard; ADMIN não).
  let permissoesNegadas: Map<string, readonly string[]>;

  function token(): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local', role: 'ADMIN' })}`;
  }

  function tokenAprovador(): string {
    return `Bearer ${jwtService.sign({ sub: 'aprovador-uuid', email: 'a@ged.local', role: 'ADMIN' })}`;
  }

  // VIEWER do departamento do documento, aprovador.
  function tokenAprovadorDoDept(): string {
    return `Bearer ${jwtService.sign({ sub: 'aprovador-do-dept', email: 'ad@ged.local', role: 'VIEWER' })}`;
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

  function comExclusaoPendente(overrides: Partial<DocumentRow> = {}): DocumentRow {
    return documento({
      exclusaoSolicitadaEm: new Date('2026-12-10T12:00:00Z'),
      exclusaoSolicitadaPor: 'user-uuid-1',
      motivoExclusaoSolicitada: 'Protocolado por erro',
      ...overrides,
    });
  }

  beforeEach(async () => {
    rows = new Map();
    aoLer = { fn: null };
    modoAtual = MODO_USO.GED;
    auditLog = jest.fn().mockResolvedValue(undefined);
    storageDelete = jest.fn().mockResolvedValue(undefined);
    permissoesNegadas = new Map();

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
          useValue: {
            hasPermission: (userId: string, nome: string) =>
              Promise.resolve(!(permissoesNegadas.get(userId) ?? []).includes(nome)),
          },
        },
        {
          provide: UserDepartmentsService,
          useValue: {
            findByUserId: (userId: string) =>
              Promise.resolve(
                userId === 'viewer-do-dept' || userId === 'aprovador-do-dept'
                  ? [{ departamentoId: DEPT }]
                  : [],
              ),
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

  describe('POST /documents/:id/pedido-exclusao', () => {
    it('should register the pedido with motivo, show the selo on the document and audit it', async () => {
      documento();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', token())
        .send({ motivo: 'Protocolado por erro' })
        .expect(201);

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(body.data.exclusaoPendente).toEqual({
        solicitadaEm: expect.any(String),
        solicitadaPor: 'user-uuid-1',
        motivo: 'Protocolado por erro',
      });
      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'SOLICITAR_EXCLUSAO_DOCUMENTO',
          usuarioId: 'user-uuid-1',
          entidadeId: DOC_ID,
          dadosNovos: expect.objectContaining({ motivoExclusaoSolicitada: 'Protocolado por erro' }),
        }),
      );
    });

    it('should let a user of the document departamento ask for the exclusão', async () => {
      documento();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', tokenViewerDoDept())
        .send({ motivo: 'Protocolado por erro' })
        .expect(201);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaPor).toBe('viewer-do-dept');
    });

    it('should require a motivo', async () => {
      documento();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', token())
        .send({ motivo: '  ' })
        .expect(400);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaEm).toBeNull();
    });

    it('should refuse a second pedido while one is pending', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', tokenAprovador())
        .send({ motivo: 'Outro motivo' })
        .expect(409);

      expect(rows.get(DOC_ID)?.motivoExclusaoSolicitada).toBe('Protocolado por erro');
    });

    it('should not exist in modo RED, where exclusão is direct', async () => {
      modoAtual = MODO_USO.RED;
      documento();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', token())
        .send({ motivo: 'Erro' })
        .expect(403);
    });

    it('should answer 404 outside the write scope, even for a Público document', async () => {
      documento({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao`)
        .set('Authorization', tokenViewerSemAcesso())
        .send({ motivo: 'Erro' })
        .expect(404);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaEm).toBeNull();
    });
  });

  describe('DELETE /documents/:id no GED', () => {
    it('should refuse direct exclusão, keeping the document out of the Lixeira', async () => {
      documento();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: 'Erro' })
        .expect(403);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });
  });

  describe('POST /documents/:id/pedido-exclusao/aprovar', () => {
    it('should send the document to the Lixeira with the motivo of the pedido and audit the aprovação', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovador())
        .expect(204);

      await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(404);
      expect(rows.get(DOC_ID)).toEqual(
        expect.objectContaining({
          excluidoEm: expect.any(Date),
          motivoExclusao: 'Protocolado por erro',
          excluidoPor: 'aprovador-uuid',
          exclusaoSolicitadaEm: null,
          exclusaoSolicitadaPor: null,
          motivoExclusaoSolicitada: null,
        }),
      );
      expect(storageDelete).not.toHaveBeenCalled();
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'APROVAR_EXCLUSAO_DOCUMENTO',
          usuarioId: 'aprovador-uuid',
          entidadeId: DOC_ID,
          dadosAnteriores: expect.objectContaining({
            exclusaoSolicitadaPor: 'user-uuid-1',
            motivoExclusaoSolicitada: 'Protocolado por erro',
          }),
          dadosNovos: expect.objectContaining({
            motivoExclusao: 'Protocolado por erro',
            excluidoPor: 'aprovador-uuid',
          }),
        }),
      );
    });

    it('should not let the solicitante approve their own pedido', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', token())
        .expect(403);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should require the aprovar exclusão permission, separate from excluir', async () => {
      comExclusaoPendente();
      permissoesNegadas.set('aprovador-do-dept', ['DOCUMENTS_APPROVE_DELETE']);

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovadorDoDept())
        .expect(403);
      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();

      permissoesNegadas.set('aprovador-do-dept', ['DOCUMENTS_DELETE']);
      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovadorDoDept())
        .expect(204);
    });

    it('should answer 409 when the pedido is decided or cancelled concurrently', async () => {
      comExclusaoPendente();
      // Outra requisição recusa o pedido logo depois desta o carregar.
      aoLer.fn = (id) => {
        const row = rows.get(id);
        if (row) {
          rows.set(id, {
            ...row,
            exclusaoSolicitadaEm: null,
            exclusaoSolicitadaPor: null,
            motivoExclusaoSolicitada: null,
          });
        }
      };

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovador())
        .expect(409);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
      expect(auditLog).not.toHaveBeenCalledWith(
        expect.objectContaining({ acao: 'APROVAR_EXCLUSAO_DOCUMENTO' }),
      );
    });

    it('should answer 409 when the pedido is replaced by a new one concurrently', async () => {
      comExclusaoPendente();
      aoLer.fn = (id) => {
        const row = rows.get(id);
        if (row) {
          rows.set(id, {
            ...row,
            exclusaoSolicitadaEm: new Date('2026-12-11T12:00:00Z'),
            exclusaoSolicitadaPor: 'viewer-do-dept',
            motivoExclusaoSolicitada: 'Outro pedido',
          });
        }
      };

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovador())
        .expect(409);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should answer 409 when there is no pending pedido', async () => {
      documento();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenAprovador())
        .expect(409);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });

    it('should answer 404 outside the write scope', async () => {
      comExclusaoPendente({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/aprovar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);

      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
    });
  });

  describe('POST /documents/:id/pedido-exclusao/recusar', () => {
    it('should close the pedido, keep the document and audit the recusa with motivo', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/recusar`)
        .set('Authorization', tokenAprovador())
        .send({ motivo: 'Documento válido' })
        .expect(200);

      const { body } = await http().get(`/documents/${DOC_ID}`).set('Authorization', token()).expect(200);
      expect(body.data.exclusaoPendente).toBeNull();
      expect(rows.get(DOC_ID)?.excluidoEm).toBeNull();
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'RECUSAR_EXCLUSAO_DOCUMENTO',
          usuarioId: 'aprovador-uuid',
          entidadeId: DOC_ID,
          dadosAnteriores: expect.objectContaining({
            exclusaoSolicitadaPor: 'user-uuid-1',
            motivoExclusaoSolicitada: 'Protocolado por erro',
          }),
          dadosNovos: { motivoRecusa: 'Documento válido' },
        }),
      );
    });

    it('should answer 409 when the pedido is approved concurrently', async () => {
      comExclusaoPendente();
      aoLer.fn = (id) => {
        const row = rows.get(id);
        if (row) {
          rows.set(id, {
            ...row,
            excluidoEm: new Date(),
            motivoExclusao: 'Protocolado por erro',
            excluidoPor: 'aprovador-do-dept',
            exclusaoSolicitadaEm: null,
            exclusaoSolicitadaPor: null,
            motivoExclusaoSolicitada: null,
          });
        }
      };

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/recusar`)
        .set('Authorization', tokenAprovador())
        .send({ motivo: 'Documento válido' })
        .expect(409);

      expect(auditLog).not.toHaveBeenCalledWith(
        expect.objectContaining({ acao: 'RECUSAR_EXCLUSAO_DOCUMENTO' }),
      );
    });

    it('should require a motivo and another user, with the aprovar exclusão permission', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/recusar`)
        .set('Authorization', tokenAprovador())
        .send({})
        .expect(400);
      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/recusar`)
        .set('Authorization', token())
        .send({ motivo: 'Mudei de ideia' })
        .expect(403);
      permissoesNegadas.set('aprovador-do-dept', ['DOCUMENTS_APPROVE_DELETE']);
      await http()
        .post(`/documents/${DOC_ID}/pedido-exclusao/recusar`)
        .set('Authorization', tokenAprovadorDoDept())
        .send({ motivo: 'Documento válido' })
        .expect(403);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaEm).not.toBeNull();
    });
  });

  describe('POST /documents/:id/restaurar com Exclusão pendente', () => {
    it('should cancel the pedido and audit the cancelamento', async () => {
      comExclusaoPendente();

      const { body } = await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toEqual(expect.objectContaining({ id: DOC_ID, exclusaoPendente: null }));
      expect(rows.get(DOC_ID)).toEqual(
        expect.objectContaining({ excluidoEm: null, exclusaoSolicitadaEm: null }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO',
          usuarioId: 'user-uuid-1',
          entidadeId: DOC_ID,
          dadosAnteriores: expect.objectContaining({
            motivoExclusaoSolicitada: 'Protocolado por erro',
          }),
        }),
      );
      expect(auditLog).not.toHaveBeenCalledWith(
        expect.objectContaining({ acao: 'RESTAURAR_DOCUMENTO' }),
      );
    });

    it('should answer 404 outside the write scope', async () => {
      comExclusaoPendente({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenViewerSemAcesso())
        .expect(404);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaEm).not.toBeNull();
    });

    it('should let only the solicitante cancel; others must recusar (403)', async () => {
      comExclusaoPendente();

      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenAprovador())
        .expect(403);
      await http()
        .post(`/documents/${DOC_ID}/restaurar`)
        .set('Authorization', tokenViewerDoDept())
        .expect(403);

      expect(rows.get(DOC_ID)?.exclusaoSolicitadaEm).not.toBeNull();
      expect(auditLog).not.toHaveBeenCalledWith(
        expect.objectContaining({ acao: 'CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO' }),
      );
    });

    it('should answer 409 when the pedido is approved concurrently with the cancelamento', async () => {
      comExclusaoPendente();
      aoLer.fn = (id) => {
        const row = rows.get(id);
        if (row) {
          rows.set(id, {
            ...row,
            excluidoEm: new Date(),
            motivoExclusao: 'Protocolado por erro',
            excluidoPor: 'aprovador-uuid',
            exclusaoSolicitadaEm: null,
            exclusaoSolicitadaPor: null,
            motivoExclusaoSolicitada: null,
          });
        }
      };

      await http().post(`/documents/${DOC_ID}/restaurar`).set('Authorization', token()).expect(409);

      expect(rows.get(DOC_ID)?.excluidoEm).not.toBeNull();
    });

    it('should still answer 404 for a document neither in the Lixeira nor with a pedido', async () => {
      documento();

      await http().post(`/documents/${DOC_ID}/restaurar`).set('Authorization', token()).expect(404);
    });
  });

  describe('GET /documents/exclusoes-pendentes', () => {
    it('should list only documents with a pending pedido that the user can decide', async () => {
      comExclusaoPendente();
      documento({ id: OUTRO_DOC_ID, numeroProtocolo: '2020/000002' });

      const { body } = await http()
        .get('/documents/exclusoes-pendentes')
        .set('Authorization', tokenAprovador())
        .expect(200);

      expect(body.data.data).toEqual([
        expect.objectContaining({
          id: DOC_ID,
          numeroProtocolo: '2020/000001',
          exclusaoPendente: {
            solicitadaEm: '2026-12-10T12:00:00.000Z',
            solicitadaPor: 'user-uuid-1',
            motivo: 'Protocolado por erro',
          },
        }),
      ]);
    });

    it('should not leak a pedido outside the write scope', async () => {
      comExclusaoPendente({ nivelAcesso: NIVEL_ACESSO.PUBLICO });

      const semAcesso = await http()
        .get('/documents/exclusoes-pendentes')
        .set('Authorization', tokenViewerSemAcesso())
        .expect(200);
      expect(semAcesso.body.data.data).toEqual([]);

      const doDept = await http()
        .get('/documents/exclusoes-pendentes')
        .set('Authorization', tokenAprovadorDoDept())
        .expect(200);
      expect(doDept.body.data.data.map((d: { id: string }) => d.id)).toEqual([DOC_ID]);
    });

    it('should require the aprovar exclusão permission and modo GED', async () => {
      permissoesNegadas.set('aprovador-do-dept', ['DOCUMENTS_APPROVE_DELETE']);
      await http()
        .get('/documents/exclusoes-pendentes')
        .set('Authorization', tokenAprovadorDoDept())
        .expect(403);

      modoAtual = MODO_USO.RED;
      await http()
        .get('/documents/exclusoes-pendentes')
        .set('Authorization', tokenAprovador())
        .expect(403);
    });
  });

  describe('Exclusão direta no RED de documento com pedido pendente', () => {
    it('should close the pedido together with the exclusão', async () => {
      modoAtual = MODO_USO.RED;
      comExclusaoPendente();

      await http()
        .delete(`/documents/${DOC_ID}`)
        .set('Authorization', token())
        .send({ motivo: 'Erro' })
        .expect(204);

      expect(rows.get(DOC_ID)).toEqual(
        expect.objectContaining({ motivoExclusao: 'Erro', exclusaoSolicitadaEm: null }),
      );
    });
  });
});
