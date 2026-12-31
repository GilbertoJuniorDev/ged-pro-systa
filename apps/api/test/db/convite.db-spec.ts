import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { Department, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, SITUACAO_DO_CONVITE } from '@ged/types';
import { seedAdmin } from '@/database/seeds/admin.seed';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ConvitesService } from '@/modules/convites/convites.service';
import type { MailService } from '@/modules/mail/mail.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { UserDepartmentsRepository } from '@/modules/user-departments/user-departments.repository';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersRepository } from '@/modules/users/users.repository';
import { UsersService } from '@/modules/users/users.service';
import { tornarSuperAdmin } from './super-admin';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// O Convite contra Postgres real, com pedidos simultâneos de verdade: cada um na sua conexão.
describe('Convite (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let convites: ConvitesService;
  let criar: CreateUserWithProfileUseCase;
  let editar: UpdateUserUseCase;
  let contas: UsersService;
  let vinculos: UserDepartmentsService;
  let systa: string;
  let fin: string;
  const enviar = jest.fn();

  beforeAll(async () => {
    banco = await createEmptyDatabase('convite');
    await banco.migrar();
    ({ dataSource } = banco);
    const mudancas = new MudancaDeContasService(dataSource);
    const darPerfis = new DarPerfisService();
    criar = new CreateUserWithProfileUseCase(mudancas, darPerfis);
    editar = new UpdateUserUseCase(mudancas, darPerfis);
    contas = new UsersService(
      new UsersRepository(dataSource.getRepository(User)),
      { hasLogsByUser: () => Promise.resolve(false) } as unknown as AuditLogsService,
      mudancas,
    );
    convites = new ConvitesService(
      dataSource.getRepository(User),
      { sendConvite: enviar } as unknown as MailService,
      { get: () => 'http://localhost:3000' } as unknown as ConfigService,
    );
    vinculos = new UserDepartmentsService(new UserDepartmentsRepository(dataSource.getRepository(UserDepartment)));
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  beforeEach(async () => {
    enviar.mockReset().mockResolvedValue(undefined);
    await dataSource.query('TRUNCATE "users", "departments" CASCADE');
    systa = await pessoa('systa');
    await tornarSuperAdmin(dataSource, systa);
    ({ id: fin } = await dataSource.manager.save(Department, { nome: 'Financeiro', sigla: 'FIN' }));
  });

  async function pessoa(nome: string, dados: Partial<User> = {}): Promise<string> {
    const { id } = await dataSource.manager.save(User, {
      name: nome, email: `${nome}@teste.local`, passwordHash: 'x', ...dados,
    });
    return id;
  }

  const convidar = async (nome: string, perfilEmpresaId?: string) => {
    const { id, codigoDoConvite } = await criar.execute(systa, {
      name: nome, email: `${nome}@teste.local`, pessoaFisica: { nome, sobrenome: 'Teste' },
      ...(perfilEmpresaId && { perfilEmpresaId }),
      departamentos: [{ departamentoId: fin, perfilId: PERFIL_PRONTO.CONSULTA }],
    });
    return { id, codigo: codigoDoConvite };
  };

  const conta = (id: string) =>
    dataSource.getRepository(User).createQueryBuilder('u').addSelect(['u.passwordHash', 'u.conviteCodigoHash'])
      .where('u.id = :id', { id }).getOneOrFail();

  const recusas = (resultados: PromiseSettledResult<unknown>[]) =>
    resultados.flatMap((r) => (r.status === 'rejected' ? [r.reason as Error] : []));

  describe('pedidos simultâneos', () => {
    it('should create one password only, whoever accepts at the same time', async () => {
      const { id, codigo } = await convidar('ana');
      const senhas = Array.from({ length: 6 }, (_, i) => `Senha-Numero-${i}`);

      const resultados = await Promise.allSettled(senhas.map((senha) => convites.aceitar(codigo, senha)));

      const falhas = recusas(resultados);
      expect(falhas).toHaveLength(5);
      for (const falha of falhas) {
        expect(falha).toBeInstanceOf(BadRequestException);
        expect((falha as BadRequestException).getResponse()).toMatchObject({ details: { situacao: 'USADO' } });
      }
      const { passwordHash, convitePendente } = await conta(id);
      const criadas = await Promise.all(senhas.map((senha) => bcrypt.compare(senha, passwordHash ?? '')));
      expect(criadas).toEqual(resultados.map(({ status }) => status === 'fulfilled'));
      expect(convitePendente).toBe(false);
    }, 30_000);

    it('should let either the acceptance or the new link win, never both', async () => {
      for (let rodada = 0; rodada < 6; rodada++) {
        const { id, codigo } = await convidar(`ana${rodada}`);
        // A senha leva um tempo a preparar: o reenvio chega antes, durante e depois.
        const aceite = convites.aceitar(codigo, 'Minha-Senha-1');
        await new Promise((resolve) => setTimeout(resolve, rodada * 80));
        const [aceito, reenviado] = await Promise.allSettled([aceite, contas.renovarConvite(id, systa)]);

        expect([aceito.status, reenviado.status].sort()).toEqual(['fulfilled', 'rejected']);
        const { passwordHash, convitePendente } = await conta(id);
        expect(convitePendente).toBe(reenviado.status === 'fulfilled');
        expect(passwordHash === null).toBe(convitePendente);
        if (reenviado.status === 'rejected') expect(reenviado.reason).toBeInstanceOf(ConflictException);
        if (reenviado.status === 'fulfilled') {
          expect(await convites.situacao(codigo)).toBe(SITUACAO_DO_CONVITE.INVALIDO);
          expect(await convites.situacao(reenviado.value.codigo)).toBe(SITUACAO_DO_CONVITE.VALIDO);
        }
      }
    }, 30_000);

    it('should not open an account deactivated while the password was being prepared', async () => {
      const { id, codigo } = await convidar('ana');

      const [aceito] = await Promise.allSettled([convites.aceitar(codigo, 'Minha-Senha-1'), contas.setActive(id, false, systa)]);

      expect(aceito.status).toBe('rejected');
      expect(await conta(id)).toMatchObject({ passwordHash: null, convitePendente: true, isActive: false });
    });

    it('should leave only the last link valid when it is sent again several times at once', async () => {
      const { id } = await convidar('ana');

      const novos = await Promise.all([1, 2, 3, 4].map(() => contas.renovarConvite(id, systa)));

      const situacoes = await Promise.all(novos.map(({ codigo }) => convites.situacao(codigo)));
      expect(situacoes.filter((s) => s === SITUACAO_DO_CONVITE.VALIDO)).toHaveLength(1);
    });

    it('should not say that a link was sent when only a previous one was', async () => {
      const { id, codigo } = await convidar('ana');
      const ana = await conta(id);
      await contas.renovarConvite(id, systa);

      await convites.enviar(ana, codigo);

      expect((await conta(id)).conviteEnviadoEm).toBeNull();
    });
  });

  describe('sempre resta um Administrador que já entra', () => {
    it.each<[string, (id: string) => Promise<unknown>]>([
      ['retirar o perfil', (id) => editar.execute(systa, id, { perfilEmpresaId: null })],
      ['desativar', (id) => contas.setActive(id, false, systa)],
      ['excluir', (id) => contas.remove(id, systa)],
    ])('should not count a pending Convite, also with simultaneous requests: %s', async (_caso, retirar) => {
      const { id: pendente } = await convidar('pendente', PERFIL_PRONTO.ADMINISTRADOR);
      const ids = await Promise.all(
        [1, 2, 3, 4, 5].map((i) => pessoa(`adm${i}`, { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR })),
      );

      const falhas = recusas(await Promise.allSettled(ids.map(retirar)));

      expect(falhas).toEqual([expect.any(ConflictException)]);
      // Quem está pendente sai sem fazer falta.
      await retirar(pendente);
    });

    it('should count the person as soon as the Convite is accepted', async () => {
      const ada = await pessoa('ada', { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR });
      const { codigo } = await convidar('bia', PERFIL_PRONTO.ADMINISTRADOR);
      await expect(contas.setActive(ada, false, systa)).rejects.toThrow(ConflictException);

      await convites.aceitar(codigo, 'Minha-Senha-1');

      await expect(contas.setActive(ada, false, systa)).resolves.toMatchObject({ isActive: false });
    });
  });

  it('should save the e-mail in lowercase, and refuse one that already exists with another case', async () => {
    await pessoa('Bia');
    const { id } = await convidar('Ana.Maria');
    expect((await conta(id)).email).toBe('ana.maria@teste.local');

    for (const repetido of ['ANA.maria', 'bia']) {
      await expect(convidar(repetido)).rejects.toThrow('E-mail já cadastrado');
    }
    const juntos = await Promise.allSettled(['carlos', 'Carlos', 'CARLOS'].map((nome) => convidar(nome)));
    expect(recusas(juntos).map(({ message }) => message)).toEqual(Array(2).fill('E-mail já cadastrado'));
  });

  it('should list everyone with the departamentos and perfis in the same number of queries', async () => {
    const listar = async () => {
      const consultas = jest.spyOn(dataSource.logger, 'logQuery');
      const pessoas = await contas.findAll({ superAdmin: true });
      const porPessoa = await vinculos.findByUserIds(pessoas.map(({ id }) => id));
      const total = consultas.mock.calls.length;
      consultas.mockRestore();
      return { total, pessoas: pessoas.length, porPessoa };
    };
    await convidar('ana');
    const poucas = await listar();
    for (let i = 0; i < 12; i++) await convidar(`p${i}`);
    const muitas = await listar();

    expect([poucas.pessoas, muitas.pessoas]).toEqual([2, 14]);
    expect(muitas.total).toBe(poucas.total);
    expect(muitas.total).toBeGreaterThan(0);
  });

  it('should let the first Super Admin of a new installation in with the password of the environment', async () => {
    await dataSource.query('TRUNCATE "users" CASCADE');
    const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
    Object.assign(process.env, { SEED_ADMIN_EMAIL: 'primeiro@teste.local', SEED_ADMIN_PASSWORD: 'Primeira-Senha-1' });
    try {
      await seedAdmin(dataSource);
    } finally {
      Object.assign(process.env, { SEED_ADMIN_EMAIL: SEED_ADMIN_EMAIL ?? '', SEED_ADMIN_PASSWORD: SEED_ADMIN_PASSWORD ?? '' });
    }

    const primeiro = await contas.findByEmail('primeiro@teste.local');
    expect(primeiro).toMatchObject({ superAdmin: true, convitePendente: false, isActive: true });
    expect(await bcrypt.compare('Primeira-Senha-1', primeiro?.passwordHash ?? '')).toBe(true);
  });
});
