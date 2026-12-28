import { Test, type TestingModule } from '@nestjs/testing';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { CompanyService } from '@/modules/company/company.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { ModoUsoController } from '@/modules/modo-uso/modo-uso.controller';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { PublicModoUsoController } from '@/modules/public/public-modo-uso.controller';
import { SomenteGed } from '@/modules/modo-uso/exige-modo-uso.decorator';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

/** Rotas de teste: uma marcada como só-GED, outra livre. */
@Controller('rotas-teste')
class RotasTesteController {
  @Get('so-ged')
  @SomenteGed()
  soGed(): { ok: true } {
    return { ok: true };
  }

  @Get('livre')
  livre(): { ok: true } {
    return { ok: true };
  }
}

@SomenteGed()
@Controller('controller-so-ged')
class ControllerSoGedController {
  @Get()
  listar(): { ok: true } {
    return { ok: true };
  }
}

describe('Modo de uso (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let mockCompanyService: { findSingletonOrNull: jest.Mock };

  function makeToken(): string {
    return jwtService.sign({ sub: 'user-uuid-1', email: 'user@ged.local', role: 'VIEWER' });
  }

  function emModo(modoUso: 'RED' | 'GED', modoAlteradoEm: Date | null = null): void {
    mockCompanyService.findSingletonOrNull.mockResolvedValue({ id: 'company-1', modoUso, modoAlteradoEm });
  }

  beforeAll(async () => {
    mockCompanyService = { findSingletonOrNull: jest.fn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: '1h' } }),
      ],
      controllers: [ModoUsoController, PublicModoUsoController, RotasTesteController, ControllerSoGedController],
      providers: [
        ModoUsoService,
        { provide: CompanyService, useValue: mockCompanyService },
        { provide: AuditLogsService, useValue: { log: jest.fn() } },
        { provide: USER_PERMISSIONS_SERVICE, useValue: { hasPermission: jest.fn() } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        { provide: APP_GUARD, useFactory: (r: Reflector) => new JwtAuthGuard(r), inject: [Reflector] },
        { provide: APP_GUARD, useClass: ModoUsoGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();

    jwtService = moduleRef.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /modo-uso', () => {
    it('should return the current modo de uso when authenticated', async () => {
      emModo('RED', new Date('2026-12-01T10:00:00.000Z'));

      const { body } = await request(app.getHttpServer())
        .get('/modo-uso')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(200);

      expect(body.success).toBe(true);
      expect(body.data).toEqual({ modoUso: 'RED', modoAlteradoEm: '2026-12-01T10:00:00.000Z' });
    });

    it('should return GED when the company is not registered yet', async () => {
      mockCompanyService.findSingletonOrNull.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .get('/modo-uso')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(200);

      expect(body.data).toEqual({ modoUso: 'GED', modoAlteradoEm: null });
    });

    it('should return 401 when no bearer token is provided', async () => {
      await request(app.getHttpServer()).get('/modo-uso').expect(401);
    });
  });

  describe('GET /public/modo-uso', () => {
    it.each(['RED', 'GED'] as const)('should tell a visitor without login only that the modo is %s', async (modoUso) => {
      mockCompanyService.findSingletonOrNull.mockResolvedValue({
        id: 'company-1',
        razaoSocial: 'Empresa Sigilosa Ltda',
        cnpj: '00000000000191',
        modoUso,
        modoAlteradoEm: new Date('2026-12-01T10:00:00.000Z'),
      });

      const { body } = await request(app.getHttpServer()).get('/public/modo-uso').expect(200);

      expect(body).toEqual({
        success: true,
        data: { modoUso },
        message: expect.any(String),
        timestamp: expect.any(String),
      });
    });

    it('should say GED when the company is not registered yet, without saying that it is missing', async () => {
      mockCompanyService.findSingletonOrNull.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer()).get('/public/modo-uso').expect(200);

      expect(body.data).toEqual({ modoUso: 'GED' });
    });

    it('should not explain the failure when the modo cannot be read', async () => {
      mockCompanyService.findSingletonOrNull.mockRejectedValue(new Error('connection refused at db:5432'));

      const { body } = await request(app.getHttpServer()).get('/public/modo-uso').expect(500);

      expect(JSON.stringify(body)).not.toContain('5432');
    });
  });

  describe('rotas marcadas como só-GED', () => {
    it('should refuse a GED-only route with 403 when the instance is in RED', async () => {
      emModo('RED');

      const { body } = await request(app.getHttpServer())
        .get('/rotas-teste/so-ged')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(403);

      expect(body.success).toBe(false);
      expect(body.error.message).toBe('Operação disponível apenas no modo GED');
    });

    it('should allow a GED-only route when the instance is in GED', async () => {
      emModo('GED');

      const { body } = await request(app.getHttpServer())
        .get('/rotas-teste/so-ged')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(200);

      expect(body.data).toEqual({ ok: true });
    });

    it('should refuse every route of a controller marked as GED-only when in RED', async () => {
      emModo('RED');

      await request(app.getHttpServer())
        .get('/controller-so-ged')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(403);
    });

    it('should allow unmarked routes when the instance is in RED', async () => {
      emModo('RED');

      await request(app.getHttpServer())
        .get('/rotas-teste/livre')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(200);
    });

    it('should check authentication before the modo de uso', async () => {
      emModo('RED');

      await request(app.getHttpServer()).get('/rotas-teste/so-ged').expect(401);
    });
  });
});
