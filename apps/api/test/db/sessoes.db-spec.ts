import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { PasswordResetToken, RefreshToken, User } from '@ged/database';
import type { AuthTokensResponse } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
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

  async function abrirSessao(email = ana.email, senha = SENHA): Promise<AuthTokensResponse> {
    const tokens = await auth.login(email, senha);
    if (!tokens) throw new Error(`O login de ${email} foi recusado`);
    return tokens;
  }
  const entrar = async (email?: string, senha?: string) => (await abrirSessao(email, senha)).refreshToken;
  const sessoes = () => dataSource.getRepository(RefreshToken).findBy({ userId: ana.id });
  const recusado = (refreshToken: string) =>
    expect(auth.refreshTokens(refreshToken)).rejects.toThrow('Refresh token inválido ou expirado');

  const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** O código do link que chega por e-mail. */
  async function pedirTroca(email = ana.email): Promise<string> {
    recuperacao.mockClear();
    auth.forgotPassword(email);
    while (recuperacao.mock.calls.length === 0) await esperar(10);
    const [, link] = recuperacao.mock.calls[0] as [string, string];
    const { pathname, search, hash } = new URL(link);
    expect([pathname, search]).toEqual(['/reset-password', '']);
    return new URLSearchParams(hash.slice(1)).get('token') ?? '';
  }

  const trocarSenha = async (senha: string) => auth.resetPassword(await pedirTroca(), senha);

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
      const { sub, email, sid } = new JwtService({}).verify<{ sub: string; email: string; sid: string }>(accessToken, {
        secret: ENV.JWT_SECRET,
      });
      return new ContaAtualService(dataSource).resolver({ sub, email }, sid);
    };
    const fechado = (accessToken: string) => expect(abrir(accessToken)).rejects.toThrow('Token de acesso inválido');

    it('should be good while the session is open, renewals included', async () => {
      const { accessToken, refreshToken } = await abrirSessao();
      const renovada = await auth.refreshTokens(refreshToken);

      await expect(abrir(accessToken)).resolves.toMatchObject({ sub: ana.id });
      await expect(abrir(renovada.accessToken)).resolves.toMatchObject({ sub: ana.id });
    });

    it('should end with the session, and only with its own', async () => {
      const aqui = await abrirSessao();
      const renovada = await auth.refreshTokens(aqui.refreshToken);
      const ali = await abrirSessao();

      await auth.logout(aqui.refreshToken);

      await fechado(aqui.accessToken);
      await fechado(renovada.accessToken);
      await expect(abrir(ali.accessToken)).resolves.toMatchObject({ sub: ana.id });
    });

    it('should end when the password is changed', async () => {
      const { accessToken } = await abrirSessao();

      await trocarSenha('Senha-Nova-2');

      await fechado(accessToken);
    });
  });

  it.each<[string, () => Promise<unknown>]>([
    ['the password is changed', () => trocarSenha(SENHA)],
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

    await expect(auth.refreshTokens(primeira)).resolves.toMatchObject({ refreshToken: segunda });
    const prazos = (await sessoes()).map(({ expiresAt }) => expiresAt.getTime() - Date.now()).sort((a, b) => a - b);
    expect(prazos).toHaveLength(2);
    expect(prazos[0]).toBeLessThanOrEqual(60_000);
    expect(prazos[1]).toBeGreaterThan(60_000);

    await dataSource.query(`UPDATE "refresh_tokens" SET "expires_at" = "expires_at" - INTERVAL '61 seconds'`);
    await recusado(primeira);
    await auth.refreshTokens(segunda);
    // A que venceu sai do banco quando a pessoa renova.
    expect((await sessoes()).every(({ expiresAt }) => expiresAt > new Date())).toBe(true);
  });

  it('should open one session only for the requests of one page, sent with the same token', async () => {
    const primeira = await entrar();

    const daPagina = await Promise.all(Array.from({ length: 12 }, () => auth.refreshTokens(primeira)));

    const [segunda = '', ...outras] = new Set(daPagina.map(({ refreshToken }) => refreshToken));
    expect(outras).toEqual([]);
    expect(await sessoes()).toHaveLength(2);

    // Um pedido atrasado da primeira, quando a segunda também já foi renovada, chega à sessão atual.
    const { refreshToken: terceira } = await auth.refreshTokens(segunda);
    await expect(auth.refreshTokens(primeira)).resolves.toMatchObject({ refreshToken: terceira });
    expect(await sessoes()).toHaveLength(3);
    await expect(auth.refreshTokens(terceira)).resolves.toHaveProperty('accessToken');
  });

  it('should leave no session of the old password when the login and the change arrive together', async () => {
    let senha = SENHA;
    // Conferir a senha leva um tempo: a troca chega antes, durante e depois.
    for (const [i, atraso] of [0, 0, 1, 2, 4, 8, 16, 230, 260, 300].entries()) {
      const nova = `Senha-Nova-${i}`;
      const codigo = await pedirTroca();

      const troca = auth.resetPassword(codigo, nova);
      await esperar(atraso);
      await Promise.all([troca, ...[1, 2, 3].map(() => auth.login(ana.email, senha))]);

      expect(await sessoes()).toEqual([]);
      senha = nova;
    }
    await entrar(ana.email, senha);
  }, 60_000);

  it('should change one password only when the same link is used several times at once', async () => {
    const codigo = await pedirTroca();
    const senhas = Array.from({ length: 6 }, (_, i) => `Senha-Numero-${i}`);

    const resultados = await Promise.allSettled(senhas.map((senha) => auth.resetPassword(codigo, senha)));

    const recusas = resultados.flatMap((r) => (r.status === 'rejected' ? [String(r.reason)] : []));
    expect(recusas).toEqual(Array(5).fill('BadRequestException: Token inválido ou expirado'));
    const entraram = await Promise.all(senhas.map(async (senha) => (await auth.login(ana.email, senha)) !== null));
    expect(entraram).toEqual(resultados.map(({ status }) => status === 'fulfilled'));
    await expect(auth.resetPassword(codigo, 'Outra-Senha-1')).rejects.toThrow('Token inválido ou expirado');
  }, 30_000);

  it('should not write a recovered password over a pending Convite', async () => {
    const codigo = await pedirTroca();
    await dataSource.manager.update(User, { id: ana.id }, { convitePendente: true, passwordHash: null });

    await expect(auth.resetPassword(codigo, 'Senha-Nova-1')).rejects.toThrow('Token inválido ou expirado');

    const select = { convitePendente: true, passwordHash: true } as const;
    const depois = await dataSource.manager.findOneOrFail(User, { where: { id: ana.id }, select });
    expect(depois).toMatchObject({ convitePendente: true, passwordHash: null });
  });

  it('should find the person whatever the case of the e-mail, at the login and at the recovery', async () => {
    await dataSource.manager.update(User, { id: ana.id }, { email: 'Ana.Maria@Teste.local' });

    for (const digitado of ['Ana.Maria@Teste.local', 'ana.maria@teste.local', 'ANA.MARIA@TESTE.LOCAL']) {
      await expect(auth.login(digitado, SENHA)).resolves.toMatchObject({ user: { id: ana.id } });
    }
    await auth.resetPassword(await pedirTroca('ana.maria@TESTE.local'), 'Senha-Nova-1');
    expect(recuperacao).toHaveBeenCalledWith('Ana.Maria@Teste.local', expect.any(String), 'ana');
  });

  it('should keep letting in, each with the own e-mail, people whose e-mails differ only by case', async () => {
    const passwordHash = await bcrypt.hash('Senha-Da-Outra-1', 4);
    const outra = await dataSource.manager.save(User, { name: 'outra', email: 'ANA@teste.local', passwordHash });

    await expect(auth.login('ana@teste.local', SENHA)).resolves.toMatchObject({ user: { id: ana.id } });
    await expect(auth.login('ANA@teste.local', 'Senha-Da-Outra-1')).resolves.toMatchObject({ user: { id: outra.id } });
    await expect(auth.login('ANA@teste.local', SENHA)).resolves.toBeNull();
    // De qual das duas seria, não há como saber.
    await expect(auth.login('Ana@teste.local', SENHA)).resolves.toBeNull();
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
