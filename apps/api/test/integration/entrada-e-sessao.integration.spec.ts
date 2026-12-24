import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PasswordResetToken, RefreshToken, type User } from '@ged/database';
import { configurarHttp } from '@/config/configurar-http';
import { validate } from '@/config/env.validation';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { AuthService } from '@/modules/auth/auth.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { DepartmentsService } from '@/modules/departments/departments.service';
import { MailService } from '@/modules/mail/mail.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { UserPermissionsService } from '@/modules/user-permissions/user-permissions.service';
import { UsersService } from '@/modules/users/users.service';

const JWT_SECRET = 'x'.repeat(32);
const JWT_REFRESH_SECRET = 'y'.repeat(32);
const SENHA = 'Senha@12345';
const ANA = 'ana@ged.local';
const BIA = 'bia@ged.local';

const ENV: Record<string, unknown> = {
  DATABASE_URL: 'postgresql://ged:ged@localhost:1/ged',
  JWT_SECRET,
  JWT_REFRESH_SECRET,
  MAIL_HOST: 'localhost',
  S3_BUCKET: 'ged-conteudos',
  S3_REGION: 'us-east-1',
};

type Sessao = Pick<RefreshToken, 'id' | 'token' | 'userId' | 'expiresAt'>;

describe('Entrada e sessão (integration)', () => {
  let app: NestExpressApplication;
  let usuarios: User[];
  let sessoes: Sessao[];

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash(SENHA, 4);
    usuarios = [ANA, BIA].map(
      (email, indice) =>
        ({
          id: `0000000${indice}-0000-4000-8000-000000000000`,
          email,
          name: email,
          role: 'ADMIN',
          isActive: true,
          passwordHash,
        }) as User,
    );
  });

  async function iniciar(env: Record<string, unknown> = {}): Promise<void> {
    sessoes = [];
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: () => validate({ ...ENV, ...env }),
        }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        JwtStrategy,
        {
          provide: UsersService,
          useValue: {
            findByEmail: (email: string) =>
              Promise.resolve(usuarios.find((u) => u.email === email) ?? null),
            findById: (id: string) => Promise.resolve(usuarios.find((u) => u.id === id) ?? null),
          },
        },
        {
          provide: getRepositoryToken(RefreshToken),
          useValue: {
            find: ({ where }: { where: { userId: string } }) =>
              Promise.resolve(sessoes.filter((s) => s.userId === where.userId)),
            create: (dados: Omit<Sessao, 'id'>) => ({ id: `sessao-${sessoes.length}`, ...dados }),
            save: (sessao: Sessao) => {
              sessoes.push(sessao);
              return Promise.resolve(sessao);
            },
            delete: ({ id }: { id: string }) => {
              sessoes = sessoes.filter((s) => s.id !== id);
              return Promise.resolve({});
            },
          },
        },
        { provide: getRepositoryToken(PasswordResetToken), useValue: {} },
        { provide: MailService, useValue: {} },
        { provide: UserPermissionsService, useValue: {} },
        { provide: AuditLogsService, useValue: { log: () => Promise.resolve() } },
        { provide: DepartmentsService, useValue: {} },
        { provide: UserDepartmentsService, useValue: {} },
        { provide: ModoUsoService, useValue: {} },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configurarHttp(app);
    await app.init();
  }

  function entrar(email: string, senha = SENHA): request.Test {
    return request(app.getHttpServer()).post('/auth/login').send({ email, password: senha });
  }

  function renovar(refreshToken: string): request.Test {
    return request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
  }

  async function sessaoDe(email: string): Promise<string> {
    const { body } = await entrar(email).expect(200);
    return body.data.refreshToken as string;
  }

  afterEach(async () => {
    await app.close();
  });

  describe('POST /auth/refresh', () => {
    beforeEach(() => iniciar());

    it('should renew the session with the token issued by the login', async () => {
      const { body } = await renovar(await sessaoDe(ANA)).expect(200);

      expect(body.data.user.email).toBe(ANA);
      await renovar(body.data.refreshToken).expect(200);
    });

    it.each([
      ['with another secret', { secret: 'z'.repeat(32), expiresIn: 900 }],
      ['with the access token secret', { secret: JWT_SECRET, expiresIn: 900 }],
      ['already expired', { secret: JWT_REFRESH_SECRET, expiresIn: -1 }],
    ])('should refuse a token signed %s, even with an open session', async (_caso, assinatura) => {
      await sessaoDe(ANA);
      const token = app
        .get(JwtService)
        .sign({ sub: usuarios[0]!.id, rememberMe: false }, assinatura);

      const { body } = await renovar(token).expect(401);

      expect(body.data).toBeUndefined();
      expect(sessoes).toHaveLength(1);
    });

    it('should renew the open session when an older one has already expired', async () => {
      await sessaoDe(ANA);
      sessoes[0]!.expiresAt = new Date(Date.now() - 1000);
      const atual = await sessaoDe(ANA);

      await renovar(atual).expect(200);

      expect(sessoes).toHaveLength(1);
    });
  });
});
