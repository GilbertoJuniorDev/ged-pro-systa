import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PasswordResetToken, RefreshToken, User } from '@ged/database';
import type { MailService } from '../mail/mail.service';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { BancoFalso } from '../../../test/fakes/banco.fakes';

const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const EMAIL = 'ana@ged.local';
const SENHA = 'Senha-Certa-1';
const HASH = bcrypt.hashSync(SENHA, 4);
const ENV: Readonly<Record<string, string>> = {
  JWT_SECRET: 'x'.repeat(32),
  JWT_REFRESH_SECRET: 'y'.repeat(32),
  APP_URL: 'http://localhost:3000',
};

/** A recuperação não faz quem pediu esperar: deixa o que ela começou terminar. */
const terminarOsEnvios = () => new Promise((resolve) => setImmediate(resolve));

// Com pedidos simultâneos, e a busca por e-mail, contra Postgres: test/db/sessoes.db-spec.ts.
describe('AuthService', () => {
  let service: AuthService;
  let banco: BancoFalso;
  let sendPasswordReset: jest.Mock;

  beforeEach(() => {
    banco = new BancoFalso();
    sendPasswordReset = jest.fn().mockResolvedValue(undefined);
    const usuarios = {
      findByEmail: (email: string) => banco.manager.findOne(User, { where: { email } }),
      registrarAcesso: async (id: string) => {
        await banco.manager.update(User, { id }, { ultimoAcessoEm: new Date() });
      },
    };
    service = new AuthService(
      usuarios as unknown as UsersService,
      new JwtService({}),
      { get: (nome: string) => ENV[nome], getOrThrow: (nome: string) => ENV[nome] } as unknown as ConfigService,
      { sendPasswordReset } as unknown as MailService,
      banco.repositorio(RefreshToken),
      banco.repositorio(PasswordResetToken),
    );
  });
  afterEach(() => jest.restoreAllMocks());

  const pessoa = (dados: Partial<User> = {}): User =>
    banco.inserir(User, { id: ID, name: 'Ana', email: EMAIL, passwordHash: HASH, isActive: true, ...dados });
  const sessoes = () => banco.linhas(RefreshToken);

  async function entrar(): Promise<string> {
    const tokens = await service.login(EMAIL, SENHA);
    if (!tokens) throw new Error('Login recusado');
    return tokens.refreshToken;
  }

  describe('login', () => {
    it('should open a session, save only its digest and register the access', async () => {
      pessoa();

      const tokens = await service.login(EMAIL, SENHA);

      expect(tokens).toEqual({
        accessToken: expect.any(String), refreshToken: expect.any(String), expiresIn: 900,
        user: { id: ID, email: EMAIL, name: 'Ana' },
      });
      expect(sessoes()).toEqual([expect.objectContaining({ userId: ID, token: expect.stringMatching(/^[0-9a-f]{64}$/) })]);
      expect(JSON.stringify(sessoes())).not.toContain(tokens?.refreshToken);
      expect(banco.linhas(User)[0]?.ultimoAcessoEm).toBeInstanceOf(Date);
    });

    it.each<[string, Partial<User>, string]>([
      ['the password is another', {}, 'Senha-Errada-1'],
      ['the account is inactive', { isActive: false }, SENHA],
    ])('should refuse, and open nothing, when %s', async (_caso, conta, senha) => {
      pessoa(conta);

      await expect(service.login(EMAIL, senha)).resolves.toBeNull();
      expect(sessoes()).toEqual([]);
    });

    it.each<[string, () => unknown]>([
      ['has not accepted the Convite', () => pessoa({ passwordHash: null, convitePendente: true })],
      ['does not exist', () => undefined],
    ])('should check a password all the same, and refuse, for who %s', async (_caso, preparar) => {
      preparar();
      const compare = jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);

      await expect(service.login(EMAIL, SENHA)).resolves.toBeNull();
      expect(compare).toHaveBeenCalledWith(SENHA, expect.stringMatching(/^\$2b\$12\$.{53}$/));
    });
  });

  describe('refreshTokens e logout', () => {
    it('should issue new tokens when the refresh token is valid', async () => {
      pessoa();
      const refreshToken = await entrar();

      const novos = await service.refreshTokens(refreshToken);

      expect(novos.refreshToken).not.toBe(refreshToken);
      await expect(service.refreshTokens(novos.refreshToken)).resolves.toHaveProperty('accessToken');
    });

    it('should refuse a token signed here that opens no session, or that expired', async () => {
      pessoa();
      const refreshToken = await entrar();
      const semSessao = new JwtService({}).sign({ sub: ID }, { secret: ENV.JWT_REFRESH_SECRET });
      await expect(service.refreshTokens(semSessao)).rejects.toThrow(UnauthorizedException);

      for (const sessao of sessoes()) sessao.expiresAt = new Date(Date.now() - 1000);
      await expect(service.refreshTokens(refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it.each<[string, Partial<User>]>([
      ['is inactive', { isActive: false }],
      ['has not accepted the Convite', { convitePendente: true }],
    ])('should refuse when the person %s', async (_caso, dados) => {
      const conta = pessoa();
      const refreshToken = await entrar();
      Object.assign(conta, dados);

      await expect(service.refreshTokens(refreshToken)).rejects.toThrow('Usuário inativo');
      expect(sessoes()).toHaveLength(1);
    });

    it('should refuse when the person no longer exists', async () => {
      pessoa();
      const refreshToken = await entrar();
      await banco.manager.delete(User, { id: ID });

      await expect(service.refreshTokens(refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it('should end only the session that logs out', async () => {
      pessoa();
      const refreshToken = await entrar();

      await expect(service.logout('outro-token')).rejects.toThrow(UnauthorizedException);
      expect(sessoes()).toHaveLength(1);

      await expect(service.logout(refreshToken)).resolves.toBe(ID);
      expect(sessoes()).toEqual([]);
    });

    it('should refuse a token that does not say its session, and end nothing', async () => {
      pessoa();
      await entrar();
      const semSessao = new JwtService({}).sign({ sub: ID, rememberMe: false }, { secret: ENV.JWT_REFRESH_SECRET });

      await expect(service.logout(semSessao)).rejects.toThrow(UnauthorizedException);
      expect(sessoes()).toHaveLength(1);
    });
  });

  describe('forgotPassword e resetPassword', () => {
    async function pedirTroca(): Promise<string> {
      service.forgotPassword(EMAIL);
      await terminarOsEnvios();
      const [, link] = sendPasswordReset.mock.lastCall as [string, string];
      return /#token=([0-9a-f]{64})$/.exec(link)?.[1] ?? '';
    }

    it.each<[string, () => unknown]>([
      ['no one has the e-mail', () => undefined],
      ['the Convite is pending', () => pessoa({ passwordHash: null, convitePendente: true })],
    ])('should send nothing, and say nothing, when %s', async (_caso, preparar) => {
      preparar();

      service.forgotPassword(EMAIL);
      await terminarOsEnvios();

      expect(sendPasswordReset).not.toHaveBeenCalled();
      expect(banco.linhas(PasswordResetToken)).toEqual([]);
    });

    it('should send the link to the person and keep only the last one valid', async () => {
      pessoa();
      const primeiro = await pedirTroca();
      const segundo = await pedirTroca();

      expect(sendPasswordReset).toHaveBeenLastCalledWith(EMAIL, `http://localhost:3000/reset-password#token=${segundo}`, 'Ana');
      expect(JSON.stringify(banco.linhas(PasswordResetToken))).not.toContain(segundo);
      await expect(service.resetPassword(primeiro, 'Senha-Nova-1')).rejects.toThrow(BadRequestException);
    });

    it('should change the password, once, and end the open sessions', async () => {
      pessoa();
      await entrar();
      const codigo = await pedirTroca();

      await service.resetPassword(codigo, 'Senha-Nova-1');

      expect(sessoes()).toEqual([]);
      await expect(service.login(EMAIL, SENHA)).resolves.toBeNull();
      await expect(service.login(EMAIL, 'Senha-Nova-1')).resolves.not.toBeNull();
      await expect(service.resetPassword(codigo, 'Senha-Nova-2')).rejects.toThrow(BadRequestException);
    });

    it.each<[string, () => Promise<unknown>]>([
      [
        'the link expired',
        async () => {
          for (const pedido of banco.linhas(PasswordResetToken)) pedido.expiresAt = new Date(Date.now() - 1000);
        },
      ],
      ['the person no longer exists', () => banco.manager.delete(User, { id: ID })],
    ])('should refuse when %s', async (_caso, acontecer) => {
      pessoa();
      const codigo = await pedirTroca();
      await acontecer();

      await expect(service.resetPassword(codigo, 'Senha-Nova-1')).rejects.toThrow('Token inválido ou expirado');
    });
  });
});
