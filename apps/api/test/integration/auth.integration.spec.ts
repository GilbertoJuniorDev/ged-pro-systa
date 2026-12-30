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
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { APP_GUARD } from '@nestjs/core';
import type { User } from '@ged/database';
import { contaDoToken } from '../fakes/acesso.fakes';
import { BancoFalso } from '../fakes/banco.fakes';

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
  let mockUsersService: jest.Mocked<Pick<UsersService, 'findByEmail' | 'findById' | 'registrarAcesso' | 'updatePassword'>>;
  let mockPasswordResetTokenRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let mockMailService: jest.Mocked<Pick<MailService, 'sendPasswordReset'>>;
  let mockAuditLogsService: jest.Mocked<Pick<AuditLogsService, 'log'>>;
  let mockModoUsoService: jest.Mocked<Pick<ModoUsoService, 'obterModoAtual'>>;
  let jwtService: JwtService;

  beforeAll(async () => {
    mockUsersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      registrarAcesso: jest.fn(),
      updatePassword: jest.fn(),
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

    mockAuditLogsService = {
      log: jest.fn().mockResolvedValue(undefined),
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
        { provide: getRepositoryToken(RefreshToken), useValue: new BancoFalso().repositorio(RefreshToken) },
        { provide: getRepositoryToken(PasswordResetToken), useValue: mockPasswordResetTokenRepo },
        { provide: MailService, useValue: mockMailService },
        { provide: AuditLogsService, useValue: mockAuditLogsService },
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

  describe('POST /auth/logout', () => {
    const sair = (refreshToken: unknown) => request(app.getHttpServer()).post('/auth/logout').send({ refreshToken });

    async function entrar(): Promise<{ readonly accessToken: string; readonly refreshToken: string }> {
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      mockUsersService.findByEmail.mockResolvedValue(makeUser());
      const { body } = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'admin@ged.local', password: 'Admin@12345' })
        .expect(200);
      return body.data;
    }

    // Quem volta de uma pausa já não tem o token de acesso em dia, e ainda assim sai.
    it('should end the session with its refresh token alone, and record it once', async () => {
      const { refreshToken } = await entrar();
      mockAuditLogsService.log.mockClear();

      await sair(refreshToken).expect(204);
      await sair(refreshToken).expect(204);

      expect(mockAuditLogsService.log).toHaveBeenCalledTimes(1);
      expect(mockAuditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({ usuarioId: 'user-uuid-1', acao: 'LOGOUT' }),
      );
      await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }).expect(401);
    });

    it('should refuse anything but a refresh token of this API, and record nothing', async () => {
      const { accessToken } = await entrar();
      mockAuditLogsService.log.mockClear();
      const deOutro = jwtService.sign({ sub: 'user-uuid-1', sid: 's1' }, { secret: 'z'.repeat(32), expiresIn: 900 });

      await sair(accessToken).expect(401);
      await sair(deOutro).expect(401);
      await sair(undefined).expect(400);

      expect(mockAuditLogsService.log).not.toHaveBeenCalled();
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
      mockUsersService.updatePassword.mockResolvedValue(true);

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

