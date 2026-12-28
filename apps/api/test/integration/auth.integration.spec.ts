import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { RefreshToken, PasswordResetToken } from '@ged/database';
import { AuthService } from '@/modules/auth/auth.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { UsersService, USER_REPOSITORY } from '@/modules/users/users.service';
import { MailService } from '@/modules/mail/mail.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { PonteModeloAntigo } from '@/modules/acesso/ponte-modelo-antigo';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DepartmentsService } from '@/modules/departments/departments.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { APP_GUARD } from '@nestjs/core';
import type { User } from '@ged/database';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-uuid-1',
    name: 'Admin',
    email: 'admin@ged.local',
    passwordHash: 'hashed',
    role: 'ADMIN',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    documents: [],
    refreshTokens: [],
    ...overrides,
  } as User;
}

describe('AuthController (integration)', () => {
  let app: INestApplication;
  let mockUsersService: jest.Mocked<Pick<UsersService, 'findByEmail' | 'findById' | 'create' | 'updatePassword'>>;
  let mockRefreshTokenRepo: {
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let mockPasswordResetTokenRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let mockMailService: jest.Mocked<Pick<MailService, 'sendPasswordReset'>>;
  let mockPonte: jest.Mocked<Pick<PonteModeloAntigo, 'permissoesAntigas'>>;
  let mockAuditLogsService: jest.Mocked<Pick<AuditLogsService, 'log'>>;
  let mockDepartmentsService: jest.Mocked<Pick<DepartmentsService, 'findAllActive'>>;
  let mockUserDepartmentsService: jest.Mocked<Pick<UserDepartmentsService, 'findByUserId'>>;
  let mockModoUsoService: jest.Mocked<Pick<ModoUsoService, 'obterModoAtual'>>;
  let jwtService: JwtService;

  beforeAll(async () => {
    mockUsersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      updatePassword: jest.fn(),
    };

    mockRefreshTokenRepo = {
      find: jest.fn(),
      create: jest.fn().mockImplementation((data) => data),
      save: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    };

    mockPasswordResetTokenRepo = {
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((data) => data),
      save: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    };

    mockMailService = {
      sendPasswordReset: jest.fn().mockResolvedValue(undefined),
    };

    mockPonte = {
      permissoesAntigas: jest.fn().mockResolvedValue({ permissoes: [], modulos: [] }),
    };

    mockAuditLogsService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    mockDepartmentsService = {
      findAllActive: jest.fn().mockResolvedValue([]),
    };

    mockUserDepartmentsService = {
      findByUserId: jest.fn().mockResolvedValue([]),
    };

    mockModoUsoService = {
      obterModoAtual: jest.fn().mockResolvedValue({ modoUso: 'GED', modoAlteradoEm: null }),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET,
              JWT_REFRESH_SECRET: 'test-refresh-secret-key-32-chars!',
              JWT_EXPIRY: '15m',
              JWT_REFRESH_EXPIRY: '7d',
            }),
          ],
        }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        JwtStrategy,
        contaDoToken,
        { provide: UsersService, useValue: mockUsersService },
        { provide: USER_REPOSITORY, useValue: {} },
        { provide: getRepositoryToken(RefreshToken), useValue: mockRefreshTokenRepo },
        { provide: getRepositoryToken(PasswordResetToken), useValue: mockPasswordResetTokenRepo },
        { provide: MailService, useValue: mockMailService },
        { provide: PonteModeloAntigo, useValue: mockPonte },
        { provide: AuditLogsService, useValue: mockAuditLogsService },
        { provide: DepartmentsService, useValue: mockDepartmentsService },
        { provide: UserDepartmentsService, useValue: mockUserDepartmentsService },
        { provide: ModoUsoService, useValue: mockModoUsoService },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        Reflector,
      ],
    })
      .overrideProvider('JWT_SECRET')
      .useValue(JWT_SECRET)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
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

  describe('POST /auth/login', () => {
    it('should return 200 with tokens when credentials are valid', async () => {
      const user = makeUser();
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('rt-hash' as never);
      mockUsersService.findByEmail.mockResolvedValue(user);

      const { body } = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'admin@ged.local', password: 'Admin@12345' })
        .expect(200);

      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty('accessToken');
      expect(body.data).toHaveProperty('refreshToken');
      expect(body.data).toHaveProperty('expiresIn');
    });

    it('should return 401 when credentials are invalid', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'admin@ged.local', password: 'wrong-pass12' })
        .expect(401);

      expect(body.success).toBe(false);
      expect(body.error.statusCode).toBe(401);
    });

    it('should return 400 when email is invalid', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'not-an-email', password: 'short' })
        .expect(400);

      expect(body.success).toBe(false);
    });
  });

  describe('POST /auth/refresh', () => {
    it('should return 400 when refreshToken is not a JWT', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: 'not-a-jwt' })
        .expect(400);

      expect(body.success).toBe(false);
    });

    it('should return 401 when no matching token found in database', async () => {
      const fakeToken = jwtService.sign(
        { sub: 'user-uuid-1' },
        { secret: 'test-refresh-secret-key-32-chars!', expiresIn: 900 },
      );
      mockRefreshTokenRepo.find.mockResolvedValue([]);

      const { body } = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: fakeToken })
        .expect(401);

      expect(body.success).toBe(false);
    });
  });

  describe('GET /auth/me', () => {
    it('should return 401 when no bearer token is provided', async () => {
      await request(app.getHttpServer()).get('/auth/me').expect(401);
    });

    it('should return user payload when JWT is valid', async () => {
      const token = jwtService.sign(
        { sub: 'user-uuid-1', email: 'admin@ged.local', role: 'ADMIN' },
        { secret: JWT_SECRET },
      );

      const { body } = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(body.success).toBe(true);
      expect(body.data.email).toBe('admin@ged.local');
      expect(body.data.role).toBe('ADMIN');
    });

    it('should accept the access token issued by the login', async () => {
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('rt-hash' as never);
      mockUsersService.findByEmail.mockResolvedValue(makeUser());
      const { body: login } = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'admin@ged.local', password: 'Admin@12345' })
        .expect(200);

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${login.data.accessToken}`)
        .expect(200);
    });

    it.each([
      ['has a scope', { scope: 'outra-finalidade' }],
      ['has an audience', { aud: 'outra-finalidade' }],
      ['has no user', { sub: undefined }],
      ['has an empty user', { sub: '' }],
      ['has no email', { email: undefined }],
      ['has an empty email', { email: '' }],
      ['has no role', { role: undefined }],
      ['has an unknown role', { role: 'MANAGER' }],
    ])('should return 401 when the token %s', async (_caso, diferenca) => {
      const token = jwtService.sign(
        { sub: 'user-uuid-1', email: 'admin@ged.local', role: 'ADMIN', ...diferenca },
        { secret: JWT_SECRET },
      );

      const { body } = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      expect(body.success).toBe(false);
    });

    it('should include the instance modo de uso when JWT is valid', async () => {
      mockModoUsoService.obterModoAtual.mockResolvedValue({ modoUso: 'RED', modoAlteradoEm: null });
      const token = jwtService.sign(
        { sub: 'user-uuid-1', email: 'admin@ged.local', role: 'ADMIN' },
        { secret: JWT_SECRET },
      );

      const { body } = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(body.data.modoUso).toBe('RED');
    });
  });

  describe('GET /auth/me: departamentos', () => {
    const FIN = { id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde', isActive: true };
    const RH = { id: 'dept-rh', nome: 'Recursos Humanos', sigla: 'RH', icone: null, cor: null, isActive: true };
    const ANTIGO = { id: 'dept-antigo', nome: 'Antigo', isActive: false };

    async function departamentosDe(role: string): Promise<unknown> {
      const token = jwtService.sign(
        { sub: 'user-uuid-1', email: 'u@ged.local', role },
        { secret: JWT_SECRET },
      );
      const { body } = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      return body.data.departamentos;
    }

    beforeEach(() => {
      mockDepartmentsService.findAllActive.mockResolvedValue([FIN, RH] as never);
      mockUserDepartmentsService.findByUserId.mockResolvedValue([
        { departamento: RH },
        { departamento: ANTIGO },
      ] as never);
    });

    it.each(['SUPER_ADMIN', 'ADMIN'])(
      'should return every active department to %s, linked or not',
      async (role) => {
        expect(await departamentosDe(role)).toEqual([
          { id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde' },
          { id: 'dept-rh', nome: 'Recursos Humanos', sigla: 'RH', icone: null, cor: null },
        ]);
      },
    );

    it('should return only the active linked departments to the other users', async () => {
      expect(await departamentosDe('VIEWER')).toEqual([{ id: 'dept-rh', nome: 'Recursos Humanos', sigla: 'RH', icone: null, cor: null }]);
    });

    it('should return an empty list to a user without active departments', async () => {
      mockUserDepartmentsService.findByUserId.mockResolvedValue([{ departamento: ANTIGO }] as never);

      expect(await departamentosDe('VIEWER')).toEqual([]);
    });
  });

  describe('POST /auth/logout', () => {
    it('should return 401 when no bearer token is provided', async () => {
      const refreshToken = jwtService.sign(
        { sub: 'user-uuid-1' },
        { secret: 'test-refresh-secret-key-32-chars!', expiresIn: 900 },
      );
      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken })
        .expect(401);
    });

    it('should return 204 when logout is successful', async () => {
      const accessToken = jwtService.sign(
        { sub: 'user-uuid-1', email: 'admin@ged.local', role: 'ADMIN' },
        { secret: JWT_SECRET },
      );
      const refreshToken = jwtService.sign(
        { sub: 'user-uuid-1' },
        { secret: 'test-refresh-secret-key-32-chars!', expiresIn: 900 },
      );
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      mockRefreshTokenRepo.find.mockResolvedValue([
        {
          id: 'rt-1',
          token: 'hash',
          userId: 'user-uuid-1',
          expiresAt: new Date(Date.now() + 86400000),
        },
      ]);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken })
        .expect(204);
    });
  });

  describe('POST /auth/forgot-password', () => {
    it('should return 200 with generic message even when email does not exist', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'nobody@ged.local' })
        .expect(200);

      expect(body.success).toBe(true);
      expect(body.data.message).toContain('instruções');
      expect(mockMailService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should return 200 and send email when user exists', async () => {
      const user = makeUser();
      mockUsersService.findByEmail.mockResolvedValue(user);

      const { body } = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: user.email })
        .expect(200);

      expect(body.success).toBe(true);
      expect(mockMailService.sendPasswordReset).toHaveBeenCalledWith(
        user.email,
        expect.stringContaining('/reset-password?token='),
        user.name,
      );
    });

    it('should return 400 when email is not valid', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'not-valid' })
        .expect(400);

      expect(body.success).toBe(false);
    });
  });

  describe('POST /auth/reset-password', () => {
    it('should return 400 when token is invalid (not found)', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'a'.repeat(64), newPassword: 'NewP@ssw0rd' })
        .expect(400);

      expect(body.success).toBe(false);
      expect(body.error.statusCode).toBe(400);
    });

    it('should return 400 when token is expired', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue({
        id: 'prt-1',
        tokenHash: 'hash',
        userId: 'user-uuid-1',
        expiresAt: new Date(Date.now() - 1000),
      });

      const { body } = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'a'.repeat(64), newPassword: 'NewP@ssw0rd' })
        .expect(400);

      expect(body.success).toBe(false);
    });

    it('should return 400 when token is shorter than 64 chars', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'short', newPassword: 'NewP@ssw0rd' })
        .expect(400);

      expect(body.success).toBe(false);
    });

    it('should return 400 when password does not meet complexity requirements', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'a'.repeat(64), newPassword: 'alllowercase1' })
        .expect(400);

      expect(body.success).toBe(false);
    });

    it('should return 200 and update password when token is valid', async () => {
      const user = makeUser();
      mockPasswordResetTokenRepo.findOne.mockResolvedValue({
        id: 'prt-1',
        tokenHash: 'hash',
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      mockUsersService.findById.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('new-hash' as never);
      mockUsersService.updatePassword.mockResolvedValue(undefined);

      const { body } = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'a'.repeat(64), newPassword: 'NewP@ssw0rd1' })
        .expect(200);

      expect(body.success).toBe(true);
      expect(body.data.message).toContain('sucesso');
      expect(mockUsersService.updatePassword).toHaveBeenCalledWith(user.id, 'new-hash');
    });
  });
});

