import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { Department, Perfil, PhysicalPerson, ROLE, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import type { IAddressRepository } from '@/modules/physical-person/interfaces/address-repository.interface';
import type { IPhoneRepository } from '@/modules/physical-person/interfaces/phone-repository.interface';
import { PhysicalPersonRepository } from '@/modules/physical-person/physical-person.repository';
import { PhysicalPersonService } from '@/modules/physical-person/physical-person.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersRepository } from '@/modules/users/users.repository';
import { UsersService } from '@/modules/users/users.service';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Dar perfis contra Postgres real, com pedidos simultâneos de verdade: cada um na sua conexão e na
// sua transação. Banco próprio, com os perfis que a migration cria.
describe('Dar perfis (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let criar: CreateUserWithProfileUseCase;
  let editar: UpdateUserUseCase;
  let contas: UsersService;
  let dadosPessoais: PhysicalPersonService;
  let systa: string;
  let fin: string;
  let rh: string;

  beforeAll(async () => {
    banco = await createEmptyDatabase('dar_perfis');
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
    dadosPessoais = new PhysicalPersonService(
      new PhysicalPersonRepository(dataSource.getRepository(PhysicalPerson)),
      {} as IAddressRepository,
      {} as IPhoneRepository,
      dataSource,
    );
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE "users", "departments" CASCADE');
    systa = await pessoa('systa', { role: ROLE.SUPER_ADMIN });
    ({ id: fin } = await dataSource.manager.save(Department, { nome: 'Financeiro', sigla: 'FIN' }));
    ({ id: rh } = await dataSource.manager.save(Department, { nome: 'RH', sigla: 'RH' }));
  });

  async function pessoa(nome: string, dados: Partial<User> = {}): Promise<string> {
    const { id } = await dataSource.manager.save(User, {
      name: nome, email: `${nome}@teste.local`, passwordHash: 'x', role: ROLE.VIEWER, ...dados,
    });
    return id;
  }

  const administrador = (nome: string) =>
    pessoa(nome, { role: ROLE.ADMIN, perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR });

  const administradoresAtivos = () =>
    dataSource.manager.countBy(User, { isActive: true, perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR });

  async function perfisDe(id: string) {
    const { role, perfilEmpresaId } = await dataSource.manager.findOneByOrFail(User, { id });
    const vinculos = await dataSource.manager.findBy(UserDepartment, { usuarioId: id });
    return { role, empresa: perfilEmpresaId, departamentos: Object.fromEntries(vinculos.map((v) => [v.departamentoId, v.perfilId])) };
  }

  const recusas = (resultados: PromiseSettledResult<unknown>[]) =>
    resultados.flatMap((r) => (r.status === 'rejected' ? [r.reason as Error] : []));

  describe('cadastro e edição', () => {
    const ana = { name: 'Ana Souza', email: 'ana@teste.local', password: 'Senha-Teste-1' };

    it('should store the perfis of a new person and every change made later', async () => {
      const { id } = await criar.execute(systa, {
        ...ana,
        pessoaFisica: { nome: 'Ana', sobrenome: 'Souza', cpf: '00000000191' },
        perfilEmpresaId: PERFIL_PRONTO.AUDITOR,
        departamentos: [{ departamentoId: fin, perfilId: PERFIL_PRONTO.CONSULTA }],
      });
      expect(await perfisDe(id)).toEqual({
        role: ROLE.VIEWER,
        empresa: PERFIL_PRONTO.AUDITOR,
        departamentos: { [fin]: PERFIL_PRONTO.CONSULTA },
      });

      await editar.execute(systa, id, {
        perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR,
        departamentos: [
          { departamentoId: fin, perfilId: PERFIL_PRONTO.GESTOR_DOCUMENTAL },
          { departamentoId: rh, perfilId: PERFIL_PRONTO.PROTOCOLISTA },
        ],
      });
      expect(await perfisDe(id)).toEqual({
        role: ROLE.ADMIN,
        empresa: PERFIL_PRONTO.ADMINISTRADOR,
        departamentos: { [fin]: PERFIL_PRONTO.GESTOR_DOCUMENTAL, [rh]: PERFIL_PRONTO.PROTOCOLISTA },
      });

      await administrador('outra');
      await editar.execute(systa, id, { perfilEmpresaId: null, departamentos: [] });
      expect(await perfisDe(id)).toEqual({ role: ROLE.VIEWER, empresa: null, departamentos: {} });
    });

    it('should leave nothing behind when a perfil is refused', async () => {
      const ada = await administrador('ada');
      const { id: comSigilosos } = await dataSource.manager.save(Perfil, {
        nome: 'Com sigilosos', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'ACESSAR_SIGILOSOS'],
      });

      await expect(
        criar.execute(ada, {
          ...ana,
          pessoaFisica: { nome: 'Ana', sobrenome: 'Souza' },
          departamentos: [{ departamentoId: fin, perfilId: comSigilosos }],
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(await dataSource.manager.existsBy(User, { email: ana.email })).toBe(false);
      await dataSource.manager.delete(Perfil, { id: comSigilosos });
    });
  });

  describe('a própria conta', () => {
    // O Postgres acha a mesma pessoa pelo id em maiúsculas.
    it('should recognise the person however the id is written', async () => {
      const ada = await administrador('ada');
      await administrador('bia');
      const antes = await perfisDe(ada);
      const id = ada.toUpperCase();

      await expect(contas.setActive(id, false, ada)).rejects.toThrow(BadRequestException);
      await expect(contas.remove(id, ada)).rejects.toThrow(BadRequestException);
      await expect(editar.execute(ada, id, { perfilEmpresaId: null })).rejects.toThrow(ForbiddenException);

      expect(await perfisDe(ada)).toEqual(antes);
      expect(await administradoresAtivos()).toBe(2);
    });

    it('should treat the dados pessoais the same way, however the id is written', async () => {
      const ana = await pessoa('ana');
      const id = ana.toUpperCase();

      const { userId } = await dadosPessoais.create(ana, id, { userId: id, nome: 'Ana', sobrenome: 'Souza', cpf: null });
      await expect(dadosPessoais.update(ana, id, { cpf: '52998224725' })).rejects.toThrow(ForbiddenException);
      await expect(dadosPessoais.findByUserId(ana, systa.toUpperCase())).rejects.toThrow(ForbiddenException);

      expect(userId).toBe(ana);
      expect((await dadosPessoais.findByUserId(ana, id)).cpf).toBeNull();
    });
  });

  describe('pedidos simultâneos: sempre resta um Administrador ativo', () => {
    // Mais pedidos que conexões do pool: quem espera a trava não pode impedir quem a tem.
    const TODOS = 15;

    it.each<[string, (id: string) => Promise<unknown>]>([
      ['retirar o perfil', (id) => editar.execute(systa, id, { perfilEmpresaId: null })],
      ['trocar o perfil', (id) => editar.execute(systa, id, { perfilEmpresaId: PERFIL_PRONTO.AUDITOR })],
      ['desativar', (id) => contas.setActive(id, false, systa)],
      ['excluir', (id) => contas.remove(id, systa)],
    ])('%s', async (_caso, retirar) => {
      const ids = await Promise.all(Array.from({ length: TODOS }, (_, i) => administrador(`adm${i}`)));

      const falhas = recusas(await Promise.allSettled(ids.map(retirar)));

      expect(falhas).toEqual([expect.any(ConflictException)]);
      expect(await administradoresAtivos()).toBe(1);
    });

    it('should hold with a different act for each of the last two', async () => {
      for (let rodada = 0; rodada < 10; rodada++) {
        const [a, b] = [await administrador(`a${rodada}`), await administrador(`b${rodada}`)];

        const falhas = recusas(
          await Promise.allSettled([
            contas.setActive(a, false, systa),
            rodada % 2 === 0 ? contas.remove(b, systa) : editar.execute(systa, b, { perfilEmpresaId: null }),
          ]),
        );

        expect(falhas).toEqual([expect.any(ConflictException)]);
        expect(await administradoresAtivos()).toBe(1);
        await dataSource.query('DELETE FROM "users" WHERE "id" = ANY($1)', [[a, b]]);
      }
    });

    it('should refuse the one who has just lost the perfil when two take it from each other', async () => {
      const [ada, bia] = [await administrador('ada'), await administrador('bia')];
      await administrador('caio');

      const falhas = recusas(
        await Promise.allSettled([
          editar.execute(ada, bia, { perfilEmpresaId: null }),
          editar.execute(bia, ada, { perfilEmpresaId: null }),
        ]),
      );

      expect(falhas).toEqual([expect.any(ForbiddenException)]);
      expect(await administradoresAtivos()).toBe(2);
    });
  });

  describe('pedidos simultâneos: e-mail e CPF repetidos', () => {
    const CPF = '52998224725';

    it.each([
      ['e-mail', (i: number) => ({ email: 'mesma@teste.local', cpf: null, i }), 'E-mail já cadastrado'],
      ['CPF', (i: number) => ({ email: `p${i}@teste.local`, cpf: CPF, i }), 'CPF já cadastrado'],
    ])('should register only one person with the same %s and answer 409 to the others', async (_caso, dados, mensagem) => {
      const falhas = recusas(
        await Promise.allSettled(
          [1, 2, 3, 4].map((i) => {
            const { email, cpf } = dados(i);
            return criar.execute(systa, {
              name: `Pessoa ${i}`, email, password: 'Senha-Teste-1',
              pessoaFisica: { nome: 'Pessoa', sobrenome: `${i}`, cpf },
            });
          }),
        ),
      );

      expect(falhas.map((f) => [f.constructor, f.message])).toEqual(Array(3).fill([ConflictException, mensagem]));
    });

    it('should give a CPF to only one of the people edited at the same time', async () => {
      const ids = await Promise.all([1, 2, 3, 4].map((i) => pessoa(`p${i}`)));
      const criadas = recusas(
        await Promise.allSettled(
          ids.map((id) => dadosPessoais.create(systa, id, { userId: id, nome: 'P', sobrenome: 'S', cpf: CPF })),
        ),
      );
      expect(criadas.map((f) => [f.constructor, f.message])).toEqual(Array(3).fill([ConflictException, 'CPF já cadastrado']));

      await dataSource.manager.delete(PhysicalPerson, { cpf: CPF });
      for (const id of ids) {
        const existe = await dataSource.manager.existsBy(PhysicalPerson, { userId: id });
        if (!existe) await dadosPessoais.create(systa, id, { userId: id, nome: 'P', sobrenome: 'S', cpf: null });
      }
      const editadas = recusas(
        await Promise.allSettled(ids.map((id) => dadosPessoais.update(systa, id, { cpf: CPF }))),
      );
      expect(editadas.map((f) => [f.constructor, f.message])).toEqual(Array(3).fill([ConflictException, 'CPF já cadastrado']));
    });
  });
});
