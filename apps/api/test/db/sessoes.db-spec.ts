import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { PasswordResetToken, RefreshToken, ROLE, User } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthService } from '@/modules/auth/auth.service';
import type { MailService } from '@/modules/mail/mail.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { UsersRepository } from '@/modules/users/users.repository';
import { UsersService } from '@/modules/users/users.service';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

const SENHA = 'Senha-Antiga-1';
const ENV: Readonly<Record<string, string>> = {
  JWT_SECRET: 'x'.repeat(32),
  JWT_REFRESH_SECRET: 'y'.repeat(32),
  APP_URL: 'http://localhost:3000',
};

// As sessões contra Postgres real, com pedidos simultâneos de verdade.
describe('Sessões (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let auth: AuthService;
  let contas: UsersService;
  let systa: string;
  let ana: User;
  const recuperacao = jest.fn();

  beforeAll(async () => {
    banco = await createEmptyDatabase('sessoes');
    await banco.migrar();
    ({ dataSource } = banco);
    contas = new UsersService(
      new UsersRepository(dataSource.getRepository(User)),
      {} as AuditLogsService,
      new MudancaDeContasService(dataSource),
    );
    auth = new AuthService(
      contas,
      new JwtService({}),
      { get: (nome: string) => ENV[nome], getOrThrow: (nome: string) => ENV[nome] } as unknown as ConfigService,
      { sendPasswordReset: recuperacao } as unknown as MailService,
      dataSource.getRepository(RefreshToken),
      dataSource.getRepository(PasswordResetToken),
    );
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  beforeEach(async () => {
    recuperacao.mockReset().mockResolvedValue(undefined);
    await dataSource.query('TRUNCATE "users" CASCADE');
    const passwordHash = await bcrypt.hash(SENHA, 4);
    const salvar = (name: string, role: User['role']) =>
      dataSource.manager.save(User, { name, email: `${name}@teste.local`, passwordHash, role });
    ({ id: systa } = await salvar('systa', ROLE.SUPER_ADMIN));
    ana = await salvar('ana', ROLE.VIEWER);
  });

  const entrar = async () => (await auth.login(ana)).refreshToken;
  const sessoes = () => dataSource.getRepository(RefreshToken).findBy({ userId: ana.id });
  const recusado = (refreshToken: string) =>
    expect(auth.refreshTokens(refreshToken)).rejects.toThrow('Refresh token inválido ou expirado');

  async function trocarSenha(senha: string): Promise<void> {
    auth.forgotPassword(ana.email);
    while (recuperacao.mock.calls.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
    const [, link] = recuperacao.mock.calls[0] as [string, string];
    await auth.resetPassword(new URL(link).searchParams.get('token') ?? '', senha);
  }

  it('should end only the session that logs out, among the ones open at the same time', async () => {
    const [aqui, ali] = [await entrar(), await entrar()];

    await auth.logout(aqui);

    await recusado(aqui);
    await expect(auth.refreshTokens(ali)).resolves.toHaveProperty('accessToken');
  });

  it('should end every token of the session that logs out, whichever of them it sends', async () => {
    const primeira = await entrar();
    const { refreshToken: segunda } = await auth.refreshTokens(primeira);
    const { refreshToken: terceira } = await auth.refreshTokens(segunda);
    const ali = await entrar();

    await expect(auth.logout(primeira)).resolves.toBe(ana.id);

    await recusado(primeira);
    await recusado(segunda);
    await recusado(terceira);
    await expect(auth.refreshTokens(ali)).resolves.toHaveProperty('accessToken');
    // Sair de novo não encerra nada.
    await expect(auth.logout(primeira)).resolves.toBeNull();
  });

  it('should leave no session open when the person logs out during a renewal', async () => {
    // A saída chega antes, durante e depois da renovação.
    for (const atraso of [0, 1, 2, 3, 5, 8, 15, 30]) {
      const sessao = await entrar();

      const renovacoes = Promise.allSettled([1, 2, 3, 4].map(() => auth.refreshTokens(sessao)));
      await new Promise((resolve) => setTimeout(resolve, atraso));
      await auth.logout(sessao);
      const respostas = await renovacoes;

      expect(await sessoes()).toEqual([]);
      for (const { reason } of respostas.filter((r) => r.status === 'rejected')) {
        expect(reason).toMatchObject({ message: 'Refresh token inválido ou expirado' });
      }
    }
  });

  describe('token de acesso', () => {
    const abrir = (accessToken: string) => {
      const { sub, email, role, sid } = new JwtService({}).verify<JwtPayload & { sid: string }>(accessToken, {
        secret: ENV.JWT_SECRET,
      });
      return new ContaAtualService(dataSource).resolver({ sub, email, role }, sid);
    };
    const fechado = (accessToken: string) => expect(abrir(accessToken)).rejects.toThrow('Token de acesso inválido');

    it('should be good while the session is open, renewals included', async () => {
      const { accessToken, refreshToken } = await auth.login(ana);
      const renovada = await auth.refreshTokens(refreshToken);

      await expect(abrir(accessToken)).resolves.toMatchObject({ sub: ana.id });
      await expect(abrir(renovada.accessToken)).resolves.toMatchObject({ sub: ana.id });
    });

    it('should end with the session, and only with its own', async () => {
      const aqui = await auth.login(ana);
      const renovada = await auth.refreshTokens(aqui.refreshToken);
      const ali = await auth.login(ana);

      await auth.logout(aqui.refreshToken);

      await fechado(aqui.accessToken);
      await fechado(renovada.accessToken);
      await expect(abrir(ali.accessToken)).resolves.toMatchObject({ sub: ana.id });
    });

    it('should end when the password is changed', async () => {
      const { accessToken } = await auth.login(ana);

      await trocarSenha('Senha-Nova-2');

      await fechado(accessToken);
    });
  });

  it.each<[string, () => Promise<unknown>]>([
    ['the password is changed', () => trocarSenha('Senha-Nova-2')],
    [
      'the account is deactivated and activated again',
      async () => {
        await contas.setActive(ana.id, false, systa);
        await contas.setActive(ana.id, true, systa);
      },
    ],
  ])('should keep a session ended after %s, also when the person logs in again', async (_caso, encerrar) => {
    const antiga = await entrar();
    await encerrar();
    await recusado(antiga);

    const nova = await entrar();

    await recusado(antiga);
    await expect(auth.refreshTokens(nova)).resolves.toHaveProperty('accessToken');
  });

  it('should accept the renewed token for one more minute, for the requests already on the way', async () => {
    const primeira = await entrar();
    const { refreshToken: segunda } = await auth.refreshTokens(primeira);

    await expect(auth.refreshTokens(primeira)).resolves.toHaveProperty('accessToken');
    const prazos = (await sessoes()).map(({ expiresAt }) => expiresAt.getTime() - Date.now()).sort((a, b) => a - b);
    expect(prazos).toHaveLength(3);
    expect(prazos[0]).toBeLessThanOrEqual(60_000);
    expect(prazos[1]).toBeGreaterThan(60_000);

    await dataSource.query(`UPDATE "refresh_tokens" SET "expires_at" = "expires_at" - INTERVAL '61 seconds'`);
    await recusado(primeira);
    await auth.refreshTokens(segunda);
    // A que venceu sai do banco quando a pessoa renova.
    expect((await sessoes()).every(({ expiresAt }) => expiresAt > new Date())).toBe(true);
  });

  it('should leave no session open when the account is deactivated during a renewal', async () => {
    // A desativação chega antes, durante e depois da renovação.
    for (const atraso of [0, 1, 2, 3, 5, 8, 15, 260, 320, 400]) {
      const sessao = await entrar();

      const renovacoes = Promise.allSettled([1, 2, 3, 4].map(() => auth.refreshTokens(sessao)));
      await new Promise((resolve) => setTimeout(resolve, atraso));
      await contas.setActive(ana.id, false, systa);
      await renovacoes;

      expect(await sessoes()).toEqual([]);
      await contas.setActive(ana.id, true, systa);
    }
  }, 30_000);
});
