import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { MODO_USO, type Company, type ModoUso } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { CompanyService, COMPANY_REPOSITORY } from '@/modules/company/company.service';
import type {
  ICompanyRepository,
  UpsertCompanyData,
} from '@/modules/company/interfaces/company-repository.interface';
import { ModoUsoController } from '@/modules/modo-uso/modo-uso.controller';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { ClassificarDocumentosController } from '@/modules/classificar-documentos/classificar-documentos.controller';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { DocumentsService } from '@/modules/documents/documents.service';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const USUARIO = '11111111-1111-4111-8111-111111111111';
const COMPANY_ID = '22222222-2222-4222-8222-222222222222';

/** Company singleton em memória — só o que a troca de modo usa. */
class InMemoryCompanyRepository implements ICompanyRepository {
  company: Company | null = null;
  readonly gravacoes: string[] = [];

  findSingleton(): Promise<Company | null> {
    return Promise.resolve(this.company ? { ...this.company } : null);
  }

  upsert(_data: UpsertCompanyData): Promise<Company> {
    throw new Error('não usado neste teste');
  }

  alterarModoUso(id: string, modoUso: ModoUso, modoAlteradoEm: Date): Promise<Company> {
    if (!this.company || this.company.id !== id) throw new Error('Company inexistente');
    this.gravacoes.push(modoUso);
    this.company = { ...this.company, modoUso, modoAlteradoEm };
    return Promise.resolve({ ...this.company });
  }
}

function company(modoUso: ModoUso): Company {
  return {
    id: COMPANY_ID,
    cnpj: '12345678000190',
    razaoSocial: 'Assinante LTDA',
    modoUso,
    modoAlteradoEm: null,
  } as unknown as Company;
}

describe('Troca de Modo de uso (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let companies: InMemoryCompanyRepository;
  let permissoes: string[];
  let auditLog: jest.Mock;
  let listarDossiesDaFila: jest.Mock;

  function token(role: 'SUPER_ADMIN' | 'ADMIN' | 'VIEWER'): string {
    return `Bearer ${jwtService.sign({ sub: USUARIO, email: 'u@ged.local', role })}`;
  }

  function trocar(modoUso: string, role: 'SUPER_ADMIN' | 'ADMIN' | 'VIEWER'): request.Test {
    return request(app.getHttpServer())
      .patch('/modo-uso')
      .set('Authorization', token(role))
      .send({ modoUso });
  }

  beforeEach(async () => {
    companies = new InMemoryCompanyRepository();
    permissoes = [];
    auditLog = jest.fn().mockResolvedValue(undefined);
    // Fila: o serviço da fila já lista só o que está sem Classe (coberto em
    // classificar-documentos.integration.spec.ts); aqui importa a fila abrir após a troca.
    listarDossiesDaFila = jest.fn().mockResolvedValue({
      data: [
        {
          item: {
            id: '44444444-4444-4444-8444-444444444444',
            nome: 'Processo sem Classe',
            descricao: null,
            isActive: true,
            departamentoId: null,
            arquivoId: null,
            classeId: null,
            temporalidadeId: null,
            nivelAcesso: 'RESTRITO',
            interessadoNome: null,
            interessadoDocumento: null,
            createdAt: new Date('2020-01-01T00:00:00Z'),
            updatedAt: new Date('2020-01-01T00:00:00Z'),
          },
          impedimento: null,
          diasSemClasse: 3,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ModoUsoController, ClassificarDocumentosController],
      providers: [
        ModoUsoService,
        CompanyService,
        { provide: COMPANY_REPOSITORY, useValue: companies },
        { provide: AuditLogsService, useValue: { log: auditLog } },
        {
          provide: USER_PERMISSIONS_SERVICE,
          useValue: {
            hasPermission: jest.fn(async (_u: string, nome: string) => permissoes.includes(nome)),
          },
        },
        { provide: ClassificarDocumentosService, useValue: { listarDossies: listarDossiesDaFila } },
        {
          provide: DossiesService,
          useValue: { countDocumentsByDossie: jest.fn().mockResolvedValue(new Map()) },
        },
        { provide: DocumentsService, useValue: {} },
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

  describe('RED → GED', () => {
    it('should switch to GED, stamp modoAlteradoEm and return the new modo', async () => {
      companies.company = company(MODO_USO.RED);
      const antes = Date.now();

      const { body } = await trocar('GED', 'ADMIN').expect(200);

      expect(body.success).toBe(true);
      expect(body.data.modoUso).toBe('GED');
      expect(Date.parse(body.data.modoAlteradoEm)).toBeGreaterThanOrEqual(antes - 1000);
      expect(companies.company?.modoUso).toBe('GED');
      expect(companies.company?.modoAlteradoEm).toBeInstanceOf(Date);
    });

    it('should open the Classificar documentos queue with the items sem Classe after the switch', async () => {
      companies.company = company(MODO_USO.RED);
      await request(app.getHttpServer())
        .get('/classificar-documentos/dossies')
        .set('Authorization', token('ADMIN'))
        .expect(403);

      await trocar('GED', 'ADMIN').expect(200);

      const { body } = await request(app.getHttpServer())
        .get('/classificar-documentos/dossies')
        .set('Authorization', token('ADMIN'))
        .expect(200);
      expect(body.data.data).toEqual([
        expect.objectContaining({ nome: 'Processo sem Classe', classeId: null, impedimento: null, diasSemClasse: 3 }),
      ]);
    });

    it('should allow a user holding the "trocar modo de uso" permission', async () => {
      companies.company = company(MODO_USO.RED);
      permissoes = ['MODO_USO_CHANGE'];

      await trocar('GED', 'VIEWER').expect(200);

      expect(companies.company?.modoUso).toBe('GED');
    });

    it('should refuse a user without the "trocar modo de uso" permission', async () => {
      companies.company = company(MODO_USO.RED);

      await trocar('GED', 'VIEWER').expect(403);

      expect(companies.company?.modoUso).toBe('RED');
      expect(auditLog).not.toHaveBeenCalled();
    });

    it('should record the switch in the audit log with the previous and new modo', async () => {
      companies.company = company(MODO_USO.RED);

      await trocar('GED', 'ADMIN').expect(200);

      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          usuarioId: USUARIO,
          acao: 'TROCAR_MODO_USO',
          entidade: 'company',
          entidadeId: COMPANY_ID,
          dadosAnteriores: expect.objectContaining({ modoUso: 'RED' }),
          dadosNovos: expect.objectContaining({ modoUso: 'GED' }),
        }),
      );
    });
  });

  describe('GED → RED', () => {
    it('should refuse an ADMIN with 403 and keep the instance in GED', async () => {
      companies.company = company(MODO_USO.GED);

      const { body } = await trocar('RED', 'ADMIN').expect(403);

      expect(body.error.message).toBe('Somente o Super Admin pode trocar o modo GED para RED');
      expect(companies.company?.modoUso).toBe('GED');
      expect(auditLog).not.toHaveBeenCalled();
    });

    it('should refuse a user holding the "trocar modo de uso" permission', async () => {
      companies.company = company(MODO_USO.GED);
      permissoes = ['MODO_USO_CHANGE'];

      await trocar('RED', 'VIEWER').expect(403);

      expect(companies.company?.modoUso).toBe('GED');
    });

    it('should let the Super Admin switch to RED touching only the modo (Classe e Fase preservadas)', async () => {
      companies.company = company(MODO_USO.GED);

      const { body } = await trocar('RED', 'SUPER_ADMIN').expect(200);

      expect(body.data.modoUso).toBe('RED');
      // A troca grava apenas o modo da Company: nada de Documento/Dossiê é tocado.
      expect(companies.gravacoes).toEqual(['RED']);
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'TROCAR_MODO_USO',
          dadosAnteriores: expect.objectContaining({ modoUso: 'GED' }),
          dadosNovos: expect.objectContaining({ modoUso: 'RED' }),
        }),
      );
    });
  });

  describe('validação', () => {
    it('should return 409 when the instance is already in the requested modo', async () => {
      companies.company = company(MODO_USO.GED);

      const { body } = await trocar('GED', 'SUPER_ADMIN').expect(409);

      expect(body.error.message).toBe('A instância já está no modo GED');
      expect(auditLog).not.toHaveBeenCalled();
    });

    it('should return 409 when the Empresa is not registered yet', async () => {
      const { body } = await trocar('RED', 'SUPER_ADMIN').expect(409);

      expect(body.error.message).toBe('Cadastre os dados da Empresa antes de trocar o Modo de uso');
    });

    it('should return 400 for an unknown modo', async () => {
      companies.company = company(MODO_USO.RED);

      await trocar('OUTRO', 'ADMIN').expect(400);
    });

    it('should return 401 without a bearer token', async () => {
      await request(app.getHttpServer()).patch('/modo-uso').send({ modoUso: 'GED' }).expect(401);
    });
  });
});
