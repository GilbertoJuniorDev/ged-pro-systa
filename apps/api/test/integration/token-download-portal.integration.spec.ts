import { Readable } from 'node:stream';
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  DOCUMENT_FASE,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DocumentLead,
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
import { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { PublicDocumentsController } from '@/modules/public/public-documents.controller';
import { PublicDocumentsRepository } from '@/modules/public/public-documents.repository';
import { PublicDocumentsService } from '@/modules/public/public-documents.service';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const OUTRO_DOC_ID = '33333333-3333-4333-8333-000000000002';
const CONTEUDO = 'conteúdo do edital';
const MINUTO = 60_000;

function documentoPublico(id: string) {
  return {
    id,
    nome: 'Edital',
    descricao: null,
    validade: null,
    nivelAcesso: NIVEL_ACESSO.PUBLICO,
    departamentoId: null,
    classeId: null,
    classe: null,
    temporalidadeId: null,
    temporalidade: null,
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
    arquivoNome: 'edital.txt',
    arquivoChave: 'chave',
    arquivoMimeType: 'text/plain',
    arquivoTamanho: Buffer.byteLength(CONTEUDO),
    isActive: true,
    destaque: false,
    exigeCadastro: true,
    criadoPor: null,
    excluidoEm: null,
    motivoExclusao: null,
    excluidoPor: null,
    exclusaoSolicitadaEm: null,
    exclusaoSolicitadaPor: null,
    motivoExclusaoSolicitada: null,
    createdAt: new Date('2020-01-01T00:00:00Z'),
    updatedAt: new Date('2020-01-01T00:00:00Z'),
  };
}

describe('Token de download do portal (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function cadastrarVisitante(documentoId = DOC_ID): Promise<string> {
    const { body } = await http()
      .post(`/public/documents/${documentoId}/acesso`)
      .send({
        email: 'visitante@example.com',
        nome: 'Fulano de Tal',
        documento: '111.444.777-35',
        tipoDocumento: 'CPF',
      })
      .expect(200);
    return body.data.downloadToken;
  }

  function tokenDeLogin(role: string, sub = 'user-uuid-1'): string {
    return jwtService.sign({ sub, email: 'u@ged.local', role }, { expiresIn: 900 });
  }

  function baixarNoPortal(token: string, documentoId = DOC_ID): request.Test {
    return http().get(`/public/documents/${documentoId}/download`).query({ token });
  }

  beforeAll(async () => {
    const documentos = [documentoPublico(DOC_ID), documentoPublico(OUTRO_DOC_ID)];
    const findById = (id: string) => Promise.resolve(documentos.find((d) => d.id === id) ?? null);
    const semLinhas = { find: jest.fn().mockResolvedValue([]) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DocumentsController, PublicDocumentsController],
      providers: [
        DocumentsService,
        PublicDocumentsService,
        { provide: PublicDocumentsRepository, useValue: { findById } },
        {
          provide: DOCUMENT_REPOSITORY,
          useValue: {
            findById,
            findAll: () =>
              Promise.resolve({ data: documentos, total: documentos.length, page: 1, limit: 20 }),
            findNomes: () => Promise.resolve({ departamentoNome: null, protocoladoPor: null }),
          },
        },
        {
          provide: getRepositoryToken(DocumentLead),
          useValue: { create: (dados: unknown) => dados, save: () => Promise.resolve({}) },
        },
        {
          provide: STORAGE_SERVICE,
          useValue: { getStream: () => Promise.resolve(Readable.from([Buffer.from(CONTEUDO)])) },
        },
        { provide: getRepositoryToken(Dossie), useValue: {} },
        { provide: getRepositoryToken(DocumentAccessDepartment), useValue: semLinhas },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: semLinhas },
        { provide: getDataSourceToken(), useValue: {} },
        { provide: ClassesService, useValue: {} },
        { provide: UploadDocumentUseCase, useValue: {} },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: {} },
        { provide: AuditLogsService, useValue: {} },
        { provide: USER_PERMISSIONS_SERVICE, useValue: {} },
        { provide: UserDepartmentsService, useValue: { findByUserId: () => Promise.resolve([]) } },
        { provide: ModoUsoService, useValue: { permite: () => Promise.resolve(true) } },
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe.each([
    ['listar', '/documents'],
    ['detalhar', `/documents/${DOC_ID}`],
    ['baixar', `/documents/${DOC_ID}/download`],
  ])('rota autenticada de %s Documentos', (_acao, rota) => {
    it('should return 401 when the token comes from the portal registration', async () => {
      const token = await cadastrarVisitante();

      await http().get(rota).set('Authorization', `Bearer ${token}`).expect(401);
    });

    it.each(['ADMIN', 'SUPER_ADMIN', 'VIEWER'])(
      'should return 200 when the token is a login token of %s',
      async (role) => {
        await http().get(rota).set('Authorization', `Bearer ${tokenDeLogin(role)}`).expect(200);
      },
    );
  });

  describe('GET /public/documents/:id/download', () => {
    it('should deliver the Conteúdo when the visitor uses the token of that Documento', async () => {
      const { text } = await baixarNoPortal(await cadastrarVisitante()).expect(200);

      expect(text).toBe(CONTEUDO);
    });

    it('should return 403 when the token was issued for another Documento', async () => {
      await baixarNoPortal(await cadastrarVisitante(OUTRO_DOC_ID)).expect(403);
    });

    it('should return 403 when the token is a login token', async () => {
      await baixarNoPortal(tokenDeLogin('ADMIN', DOC_ID)).expect(403);
    });

    it.each([
      ['has no audience', {}],
      ['has another audience', { audience: 'outra-finalidade' }],
    ])('should return 403 when the token %s', async (_caso, opcoes) => {
      const token = jwtService.sign(
        { sub: DOC_ID, scope: 'portal-download' },
        { expiresIn: '10m', ...opcoes },
      );

      await baixarNoPortal(token).expect(403);
    });

    it('should accept the token for 10 minutes and return 403 afterwards', async () => {
      const token = await cadastrarVisitante();
      const emitidoEm = Date.now();
      const relogio = jest.spyOn(Date, 'now');

      relogio.mockReturnValue(emitidoEm + 9 * MINUTO);
      await baixarNoPortal(token).expect(200);

      relogio.mockReturnValue(emitidoEm + 10 * MINUTO + 1000);
      await baixarNoPortal(token).expect(403);
    });
  });
});
