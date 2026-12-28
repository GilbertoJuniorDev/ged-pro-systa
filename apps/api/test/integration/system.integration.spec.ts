import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { APP_GUARD } from '@nestjs/core';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { SystemController } from '@/modules/system/system.controller';
import { SystemService, REDIS_CLIENT } from '@/modules/system/system.service';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

describe('SystemController (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let mockDataSource: { query: jest.Mock };
  let mockRedisClient: { ping: jest.Mock };

  function makeToken(role: 'SUPER_ADMIN' | 'ADMIN' | 'VIEWER'): string {
    return jwtService.sign({ sub: 'user-uuid-1', email: 'user@ged.local', role });
  }

  beforeAll(async () => {
    mockDataSource = { query: jest.fn().mockResolvedValue([{ version: 'PostgreSQL 17.0' }]) };
    mockRedisClient = { ping: jest.fn().mockResolvedValue('PONG') };

    const mockUsersService = {
      findById: jest.fn().mockResolvedValue({
        id: 'user-uuid-1',
        email: 'user@ged.local',
        role: 'VIEWER',
        isActive: true,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET })],
        }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: '1h' } }),
      ],
      controllers: [SystemController],
      providers: [
        SystemService,
        RolesGuard,
        { provide: getDataSourceToken(), useValue: mockDataSource },
        { provide: REDIS_CLIENT, useValue: mockRedisClient },
        { provide: 'UsersService', useValue: mockUsersService },
        JwtStrategy,
        contaDoToken,
        Reflector,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();

    jwtService = module.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string, role: 'SUPER_ADMIN' | 'ADMIN' | 'VIEWER') =>
    request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${makeToken(role)}`);

  describe('GET /system/version', () => {
    it.each(['SUPER_ADMIN', 'ADMIN', 'VIEWER'] as const)(
      'should tell %s only the product name and version, nothing about the environment',
      async (role) => {
        const { body } = await get('/system/version', role).expect(200);

        expect(body.data).toEqual({
          appName: 'Systa GED Pro',
          version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
        });
      },
    );

    it('should return 401 when no token is provided', () => {
      return request(app.getHttpServer()).get('/system/version').expect(401);
    });
  });

  describe.each(['/system/version/admin', '/system/resources'])('GET %s', (path) => {
    it.each(['ADMIN', 'VIEWER'] as const)('should refuse %s without leaking details', async (role) => {
      const { body } = await get(path, role).expect(403);

      expect(body.data).toBeUndefined();
    });

    it('should return 401 when no token is provided', () => {
      return request(app.getHttpServer()).get(path).expect(401);
    });

    it('should answer the Super Admin', async () => {
      await get(path, 'SUPER_ADMIN').expect(200);
    });
  });

  describe('GET /system/version/admin', () => {
    it('should give the Super Admin the services, the environment and when the API started', async () => {
      const { body } = await get('/system/version/admin', 'SUPER_ADMIN').expect(200);

      expect(body.data).toMatchObject({
        dbStatus: 'online',
        redisStatus: 'online',
        environment: expect.any(String),
        nodeVersion: expect.any(String),
        dependencies: expect.any(Array),
      });
      expect(Date.parse(body.data.startedAt)).toBeLessThanOrEqual(Date.now());
    });

    it('should return dbStatus offline when database is unavailable', async () => {
      mockDataSource.query.mockRejectedValueOnce(new Error('connection refused'));

      const { body } = await get('/system/version/admin', 'SUPER_ADMIN').expect(200);

      expect(body.data.dbStatus).toBe('offline');
    });
  });
});
