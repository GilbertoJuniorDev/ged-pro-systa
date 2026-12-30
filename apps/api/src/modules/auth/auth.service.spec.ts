import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PasswordResetToken, RefreshToken, User } from '@ged/database';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { USER_REPOSITORY } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { BancoFalso } from '../../../test/fakes/banco.fakes';

// Fábrica para criar um User de teste sem passwordHash
function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-uuid-1',
    name: 'Test User',
    email: 'test@ged.local',
    passwordHash: 'hashed-password',
    role: 'VIEWER',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    documents: [],
    refreshTokens: [],
    ...overrides,
  } as User;
}

/** A recuperação não faz quem pediu esperar: deixa o que ela começou terminar. */
const terminarOsEnvios = () => new Promise((resolve) => setImmediate(resolve));

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersService: jest.Mocked<Pick<UsersService, 'findByEmail' | 'findById' | 'updatePassword' | 'registrarAcesso'>>;
  let mockJwtService: jest.Mocked<Pick<JwtService, 'sign' | 'verify'>>;
  let mockConfigService: jest.Mocked<Pick<ConfigService, 'get' | 'getOrThrow'>>;
  let banco: BancoFalso;
  let mockPasswordResetTokenRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let mockMailService: jest.Mocked<Pick<MailService, 'sendPasswordReset'>>;

  beforeEach(async () => {
    mockUsersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePassword: jest.fn().mockResolvedValue(true),
      registrarAcesso: jest.fn().mockResolvedValue(undefined),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-uuid-1', rememberMe: false }),
    };

    mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        const config: Record<string, string> = {
          JWT_EXPIRY: '15m',
          JWT_REFRESH_EXPIRY: '7d',
        };
        return config[key];
      }),
      getOrThrow: jest.fn().mockImplementation((key: string) => {
        const config: Record<string, string> = {
          JWT_SECRET: 'super-secret-jwt-key-with-32-chars!!',
          JWT_REFRESH_SECRET: 'super-refresh-secret-key-32-chars!',
        };
        return config[key];
      }),
    };

    banco = new BancoFalso();

    mockPasswordResetTokenRepo = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
    };

    mockMailService = {
      sendPasswordReset: jest.fn().mockResolvedValue(undefined),
    };

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: getRepositoryToken(RefreshToken),
          useValue: banco.repositorio(RefreshToken),
        },
        {
          provide: getRepositoryToken(PasswordResetToken),
          useValue: mockPasswordResetTokenRepo,
        },
        {
          provide: MailService,
          useValue: mockMailService,
        },
        // UsersService exige o token USER_REPOSITORY, mas aqui usamos mock direto
        {
          provide: USER_REPOSITORY,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('validateUser', () => {
    it('should return user without passwordHash when credentials are valid', async () => {
      const user = makeUser();
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      mockUsersService.findByEmail.mockResolvedValue(user);

      const result = await service.validateUser('test@ged.local', 'correct-password');

      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty('passwordHash');
      expect(result?.email).toBe('test@ged.local');
    });

    it('should return null when user is not found', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      const result = await service.validateUser('unknown@ged.local', 'any-password');

      expect(result).toBeNull();
    });

    it.each([
      ['has not accepted the Convite', () => makeUser({ passwordHash: null, convitePendente: true })],
      ['does not exist', () => null],
    ])('should check a password all the same, and refuse, for who %s', async (_caso, conta) => {
      const compare = jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      compare.mockClear();
      mockUsersService.findByEmail.mockResolvedValue(conta());

      await expect(service.validateUser('test@ged.local', 'any-password')).resolves.toBeNull();
      expect(compare).toHaveBeenCalledWith('any-password', expect.stringMatching(/^\$2b\$12\$.{53}$/));
    });

    it('should return null when password does not match', async () => {
      const user = makeUser();
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);
      mockUsersService.findByEmail.mockResolvedValue(user);

      const result = await service.validateUser('test@ged.local', 'wrong-password');

      expect(result).toBeNull();
    });

    it('should return null when user is inactive even with valid password', async () => {
      const user = makeUser({ isActive: false });
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
      mockUsersService.findByEmail.mockResolvedValue(user);

      const result = await service.validateUser('test@ged.local', 'correct-password');

      expect(result).toBeNull();
    });
  });

  describe('login', () => {
    it('should return access and refresh tokens with expiresIn', async () => {
      const user = makeUser();
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed-rt' as never);

      const result = await service.login(user);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result).toHaveProperty('expiresIn');
      expect(typeof result.expiresIn).toBe('number');
      expect(banco.linhas(RefreshToken)).toHaveLength(1);
    });

    it('should save only the digest of the refresh token', async () => {
      const { refreshToken } = await service.login(makeUser());

      const [sessao] = banco.linhas(RefreshToken);
      expect(sessao).toMatchObject({ userId: 'user-uuid-1', token: expect.stringMatching(/^[0-9a-f]{64}$/) });
      expect(JSON.stringify(sessao)).not.toContain(refreshToken);
    });
  });

  // Com pedidos simultâneos e contra Postgres: test/db/sessoes.db-spec.ts.
  describe('refreshTokens e logout', () => {
    beforeEach(() => {
      const assinados: unknown[] = [];
      mockJwtService.sign.mockImplementation((conteudo) => `token-${assinados.push(conteudo)}`);
      mockJwtService.verify.mockImplementation((token) => {
        const conteudo = assinados[Number(token.replace('token-', '')) - 1];
        if (!conteudo) throw new Error('jwt malformed');
        return conteudo as object;
      });
    });

    const entrar = async (conta: Partial<User> = {}): Promise<string> => {
      const user = banco.inserir(User, makeUser(conta));
      return (await service.login(user)).refreshToken;
    };

    it('should issue new tokens when refresh token is valid', async () => {
      const refreshToken = await entrar();

      const novos = await service.refreshTokens(refreshToken);

      expect(novos.refreshToken).not.toBe(refreshToken);
      await expect(service.refreshTokens(novos.refreshToken)).resolves.toHaveProperty('accessToken');
    });

    it('should throw UnauthorizedException when no matching token is found', async () => {
      await entrar();

      await expect(service.refreshTokens('outro-token')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException when token is expired', async () => {
      const refreshToken = await entrar();
      banco.linhas(RefreshToken)[0]!.expiresAt = new Date(Date.now() - 1000);

      await expect(service.refreshTokens(refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it.each<[string, Partial<User>]>([
      ['is inactive', { isActive: false }],
      ['has not accepted the Convite', { convitePendente: true }],
    ])('should throw UnauthorizedException when user %s', async (_caso, conta) => {
      const refreshToken = await entrar(conta);

      await expect(service.refreshTokens(refreshToken)).rejects.toThrow('Usuário inativo');
      expect(banco.linhas(RefreshToken)).toHaveLength(1);
    });

    it('should throw UnauthorizedException when user no longer exists', async () => {
      const refreshToken = await entrar();
      await banco.manager.delete(User, { id: 'user-uuid-1' });

      await expect(service.refreshTokens(refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it('should end only the session that logs out', async () => {
      const refreshToken = await entrar();

      await expect(service.logout('outro-token')).rejects.toThrow(UnauthorizedException);
      expect(banco.linhas(RefreshToken)).toHaveLength(1);

      await service.logout(refreshToken);
      expect(banco.linhas(RefreshToken)).toEqual([]);
    });

    it('should refuse a token that does not say its session, and end nothing', async () => {
      await entrar();
      const semSessao = mockJwtService.sign({ sub: 'user-uuid-1', rememberMe: false });

      await expect(service.logout(semSessao)).rejects.toThrow(UnauthorizedException);
      expect(banco.linhas(RefreshToken)).toHaveLength(1);
    });
  });

  describe('forgotPassword', () => {
    it('should silently return when email does not exist', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      service.forgotPassword('unknown@ged.local');
      await terminarOsEnvios();

      expect(mockPasswordResetTokenRepo.delete).not.toHaveBeenCalled();
      expect(mockMailService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should delete old tokens, save new token and send email when user exists', async () => {
      const user = makeUser();
      mockUsersService.findByEmail.mockResolvedValue(user);
      mockPasswordResetTokenRepo.delete.mockResolvedValue({});
      mockPasswordResetTokenRepo.create.mockImplementation((data) => data);
      mockPasswordResetTokenRepo.save.mockResolvedValue({});

      service.forgotPassword(user.email);
      await terminarOsEnvios();

      expect(mockPasswordResetTokenRepo.delete).toHaveBeenCalledWith({
        userId: user.id,
      });
      expect(mockPasswordResetTokenRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: user.id }),
      );
      expect(mockPasswordResetTokenRepo.save).toHaveBeenCalledTimes(1);
      expect(mockMailService.sendPasswordReset).toHaveBeenCalledWith(
        user.email,
        expect.stringContaining('/reset-password?token='),
        user.name,
      );
    });

    it('should include a 64-char hex token in the reset URL', async () => {
      const user = makeUser();
      mockUsersService.findByEmail.mockResolvedValue(user);
      mockPasswordResetTokenRepo.delete.mockResolvedValue({});
      mockPasswordResetTokenRepo.create.mockImplementation((data) => data);
      mockPasswordResetTokenRepo.save.mockResolvedValue({});

      service.forgotPassword(user.email);
      await terminarOsEnvios();

      const [[, sentUrl]] = (mockMailService.sendPasswordReset as jest.Mock).mock.calls;
      const tokenParam = new URL(sentUrl as string).searchParams.get('token');
      expect(tokenParam).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('resetPassword', () => {
    it('should throw BadRequestException when token hash is not found', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(null);

      await expect(
        service.resetPassword('a'.repeat(64), 'NewP@ssw0rd'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when token is expired', async () => {
      const expiredPrt = {
        id: 'prt-uuid-1',
        tokenHash: 'some-hash',
        userId: 'user-uuid-1',
        expiresAt: new Date(Date.now() - 1000),
      };
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(expiredPrt);

      await expect(
        service.resetPassword('a'.repeat(64), 'NewP@ssw0rd'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update password and delete token when token is valid', async () => {
      const user = makeUser();
      const validPrt = {
        id: 'prt-uuid-1',
        tokenHash: 'some-hash',
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      };
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(validPrt);
      mockUsersService.findById.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('new-hashed-password' as never);
      mockPasswordResetTokenRepo.delete.mockResolvedValue({});

      await service.resetPassword('a'.repeat(64), 'NewP@ssw0rd');

      expect(mockUsersService.updatePassword).toHaveBeenCalledWith(
        user.id,
        'new-hashed-password',
      );
      expect(mockPasswordResetTokenRepo.delete).toHaveBeenCalledWith({
        id: validPrt.id,
      });
    });

    it('should revoke all refresh tokens for the user when password is reset', async () => {
      const user = makeUser();
      const validPrt = {
        id: 'prt-uuid-1',
        tokenHash: 'some-hash',
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      };
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(validPrt);
      mockUsersService.findById.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('new-hashed-password' as never);
      await service.login(user);
      mockPasswordResetTokenRepo.delete.mockResolvedValue({});

      await service.resetPassword('a'.repeat(64), 'NewP@ssw0rd');

      expect(banco.linhas(RefreshToken)).toEqual([]);
    });

    it('should throw BadRequestException when user no longer exists', async () => {
      const validPrt = {
        id: 'prt-uuid-1',
        tokenHash: 'some-hash',
        userId: 'user-uuid-1',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      };
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(validPrt);
      mockUsersService.findById.mockResolvedValue(null);

      await expect(
        service.resetPassword('a'.repeat(64), 'NewP@ssw0rd'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
