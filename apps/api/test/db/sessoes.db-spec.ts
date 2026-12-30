import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { PasswordResetToken, RefreshToken, User } from '@ged/database';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthService } from '@/modules/auth/auth.service';
import type { MailService } from '@/modules/mail/mail.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { UsersRepository } from '@/modules/users/users.repository';
import { UsersService } from '@/modules/users/users.service';
import { tornarSuperAdmin } from './super-admin';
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
    const salvar = (name: string) =>
      dataSource.manager.save(User, { name, email: `${name}@teste.local`, passwordHash });
    ({ id: systa } = await salvar('systa'));
    await tornarSuperAdmin(dataSource, systa);
    ana = await salvar('ana');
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

    await auth.logout(ana.id, aqui);

    await recusado(aqui);
    await expect(auth.refreshTokens(ali)).resolves.toHaveProperty('accessToken');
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
