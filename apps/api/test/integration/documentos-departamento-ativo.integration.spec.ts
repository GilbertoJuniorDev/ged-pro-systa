import { Test } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { DocumentAccessDepartment, DocumentAccessUser, Dossie } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import type { DocumentQueryFilter } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT = '11111111-1111-4111-8111-111111111111';

/**
 * O que a API aceita do Departamento ativo e o escopo que ela acrescenta por papel. Quais
 * linhas cada combinação devolve se prova no Postgres: `test/db/documents.repository.db-spec.ts`.
 */
describe('Documentos por Departamento ativo (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  const findAll = jest.fn<Promise<unknown>, [DocumentQueryFilter]>();

  const get = (path: string, role: string, sub: string) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${jwtService.sign({ sub, email: 'u@ged.local', role })}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DocumentsController],
      providers: [
        DocumentsService,
        { provide: ClassesService, useValue: {} },
        { provide: DOCUMENT_REPOSITORY, useValue: { findAll } },
        { provide: getRepositoryToken(Dossie), useValue: {} },
        { provide: getRepositoryToken(DocumentAccessDepartment), useValue: {} },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: {} },
        { provide: getDataSourceToken(), useValue: {} },
        { provide: STORAGE_SERVICE, useValue: {} },
        { provide: UploadDocumentUseCase, useValue: {} },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: {} },
        { provide: AuditLogsService, useValue: { log: jest.fn() } },
        { provide: USER_PERMISSIONS_SERVICE, useValue: { hasPermission: () => Promise.resolve(true) } },
        {
          provide: UserDepartmentsService,
          useValue: {
            findByUserId: (userId: string) =>
              Promise.resolve(userId === 'vinculado' ? [{ departamentoId: DEPT }] : []),
          },
        },
        { provide: ModoUsoService, useValue: { permite: () => Promise.resolve(true) } },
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
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(() => app.close());

  beforeEach(() => {
    findAll.mockReset().mockResolvedValue({ data: [], total: 0, page: 1, limit: 20 });
  });

  describe('GET /documents?incluirSemDepartamento', () => {
    const AVULSOS = `/documents?departamentoId=${DEPT}&semDossie=true&incluirSemDepartamento=true`;

    it.each([
      ['SUPER_ADMIN', 'super', null],
      ['ADMIN', 'admin', null],
      ['VIEWER', 'vinculado', { userId: 'vinculado', userDepartamentoIds: [DEPT] }],
      ['VIEWER', 'sem-vinculo', { userId: 'sem-vinculo', userDepartamentoIds: [] }],
    ])('should keep the access scope of %s (%s)', async (role, sub, accessScope) => {
      await get(AVULSOS, role, sub).expect(200);

      expect(findAll).toHaveBeenCalledWith({
        departamentoId: DEPT,
        semDossie: true,
        incluirSemDepartamento: true,
        accessScope,
      });
    });

    it('should refuse a value that is not a boolean', async () => {
      await get('/documents?incluirSemDepartamento=talvez', 'ADMIN', 'admin').expect(400);
    });

    it('should require a session', async () => {
      await request(app.getHttpServer()).get(AVULSOS).expect(401);
    });
  });

  describe.each(['/documents/lixeira', '/documents/exclusoes-pendentes'])(
    'GET %s?departamentoId',
    (path) => {
      it('should filter by department within the write scope of the user', async () => {
        await get(`${path}?departamentoId=${DEPT}`, 'VIEWER', 'vinculado').expect(200);

        expect(findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            departamentoId: DEPT,
            somenteAlteraveis: true,
            accessScope: { userId: 'vinculado', userDepartamentoIds: [DEPT] },
          }),
        );
      });

      it('should refuse a department that is not a UUID', async () => {
        await get(`${path}?departamentoId=financeiro`, 'ADMIN', 'admin').expect(400);
      });

      it.each([
        ['SUPER_ADMIN', 'super', null],
        ['ADMIN', 'admin', null],
        ['VIEWER', 'vinculado', { userId: 'vinculado', userDepartamentoIds: [DEPT] }],
        ['VIEWER', 'sem-vinculo', { userId: 'sem-vinculo', userDepartamentoIds: [] }],
        ['VIEWER', 'autor', { userId: 'autor', userDepartamentoIds: [] }],
      ])(
        'should include documents without departamento within the write scope of %s (%s)',
        async (role, sub, accessScope) => {
          await get(
            `${path}?departamentoId=${DEPT}&incluirSemDepartamento=true&page=2&limit=5`,
            role,
            sub,
          ).expect(200);

          expect(findAll).toHaveBeenCalledWith({
            departamentoId: DEPT,
            incluirSemDepartamento: true,
            page: 2,
            limit: 5,
            [path === '/documents/lixeira' ? 'lixeira' : 'exclusaoPendente']: true,
            somenteAlteraveis: true,
            accessScope,
          });
        },
      );

      it('should leave them out unless asked to', async () => {
        await get(`${path}?departamentoId=${DEPT}`, 'ADMIN', 'admin').expect(200);

        expect(findAll.mock.calls[0]?.[0].incluirSemDepartamento).toBeUndefined();
      });

      it('should refuse an incluirSemDepartamento that is not a boolean', async () => {
        await get(`${path}?incluirSemDepartamento=talvez`, 'ADMIN', 'admin').expect(400);
      });
    },
  );
});
