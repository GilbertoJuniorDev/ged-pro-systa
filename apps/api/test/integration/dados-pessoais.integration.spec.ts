import { Test, type TestingModule } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Address, Perfil, Phone, PhysicalPerson, User } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ConvitesService } from '@/modules/convites/convites.service';
import { PhysicalPersonController } from '@/modules/physical-person/physical-person.controller';
import {
  ADDRESS_REPOSITORY,
  PHONE_REPOSITORY,
  PHYSICAL_PERSON_REPOSITORY,
  PhysicalPersonService,
} from '@/modules/physical-person/physical-person.service';
import { AddressRepository } from '@/modules/physical-person/address.repository';
import { PhoneRepository } from '@/modules/physical-person/phone.repository';
import { PhysicalPersonRepository } from '@/modules/physical-person/physical-person.repository';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersController } from '@/modules/users/users.controller';
import { UsersService } from '@/modules/users/users.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const CPF_ANA = '52998224725';
const CPF_BIA = '39053344705';
const SYSTA = '00000000-0000-4000-8000-0000000000a1';
const GERENTE = '00000000-0000-4000-8000-0000000000a2';
const ANA = '00000000-0000-4000-8000-0000000000b1';
const BIA = '00000000-0000-4000-8000-0000000000b2';

describe('Dados pessoais (integration)', () => {
  let app: INestApplication;
  const banco = new BancoFalso();

  // O banco falso iguala nulo a nulo, ao contrário do Postgres: procurar por "sem CPF" acharia
  // outra pessoa.
  const pessoas = () => banco.linhas(PhysicalPerson);

  type Metodo = 'get' | 'post' | 'patch' | 'delete';

  // O papel do token não vale nada: quem a pessoa é está no banco.
  const pedir = (quem: string, metodo: Metodo, caminho: string, corpo?: object) =>
    request(app.getHttpServer())
      [metodo](caminho)
      .set('Authorization', `Bearer ${app.get(JwtService).sign({ sub: quem, email: 'x@ged.local', sid: banco.sessaoDe(quem) })}`)
      .send(corpo);

  const http = (metodo: Metodo, caminho: string, corpo?: object) => pedir(SYSTA, metodo, caminho, corpo);

  const cadastrar = (email: string, pessoaFisica: object) =>
    http('post', '/users', { name: 'Ana Souza', email, pessoaFisica });

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [UsersController, PhysicalPersonController],
      providers: [
        PhysicalPersonService,
        { provide: PHYSICAL_PERSON_REPOSITORY, useClass: PhysicalPersonRepository },
        { provide: getRepositoryToken(PhysicalPerson), useValue: banco.repositorio(PhysicalPerson) },
        { provide: ADDRESS_REPOSITORY, useClass: AddressRepository },
        { provide: getRepositoryToken(Address), useValue: banco.repositorio(Address) },
        { provide: PHONE_REPOSITORY, useClass: PhoneRepository },
        { provide: getRepositoryToken(Phone), useValue: banco.repositorio(Phone) },
        CreateUserWithProfileUseCase,
        DarPerfisService,
        MudancaDeContasService,
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        { provide: UsersService, useValue: { findById: (id: string) => banco.manager.findOne(User, { where: { id } }) } },
        { provide: UpdateUserUseCase, useValue: {} },
        { provide: UserDepartmentsService, useValue: { findByUserId: () => Promise.resolve([]) } },
        { provide: AuditLogsService, useValue: { log: () => Promise.resolve() } },
        { provide: ConvitesService, useValue: { enviar: () => Promise.resolve(true) } },
        JwtStrategy,
        ContaAtualService,
        Reflector,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    banco.limpar();
    const gerente = banco.inserir(Perfil, {
      nome: 'Gerente de pessoas', escopo: 'EMPRESA', permissoes: ['GERENCIAR_USUARIOS_PERFIS'],
    });
    const auditor = banco.inserir(Perfil, { nome: 'Auditor', escopo: 'EMPRESA', permissoes: ['CONSULTAR_AUDITORIA'] });
    const conta = (id: string, dados: Partial<User>) =>
      banco.inserir(User, { id, isActive: true, perfilEmpresaId: null, ...dados });
    conta(SYSTA, { superAdmin: true });
    conta(GERENTE, { perfilEmpresaId: gerente.id });
    conta(ANA, { perfilEmpresaId: auditor.id });
    conta(BIA, {});
  });

  describe('cadastro de usuário', () => {
    it('should create several people without CPF, absent, null or blank', async () => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await cadastrar('b@ged.local', { nome: 'Bia', sobrenome: 'Souza', cpf: null }).expect(201);
      await cadastrar('c@ged.local', { nome: 'Caio', sobrenome: 'Souza', cpf: ' ' }).expect(201);

      expect(pessoas().map(({ nome, cpf }) => [nome, cpf])).toEqual([['Ana', null], ['Bia', null], ['Caio', null]]);
    });

    it('should store only the digits of the CPF and refuse it for another person', async () => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', cpf: '529.982.247-25' }).expect(201);
      const { body } = await cadastrar('b@ged.local', { nome: 'Bia', sobrenome: 'Lima', cpf: CPF_ANA }).expect(409);

      expect(body.error.message).toBe('CPF já cadastrado');
      expect(pessoas().map(({ cpf }) => cpf)).toEqual([CPF_ANA]);
    });

    it.each(['12345678901', '11111111111', '5299822472', '---'])('should refuse the invalid CPF %s', async (cpf) => {
      const { body } = await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', cpf }).expect(400);

      expect(JSON.stringify(body.error)).toContain('CPF inválido');
      expect(pessoas()).toEqual([]);
    });

    it.each([{ dataNascimento: '1990-05-15' }, { sexo: 'F' }])('should not take %j', async (retirado) => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', ...retirado }).expect(400);
    });
  });

  describe('tamanho do nome da pessoa', () => {
    const LONGO = 'a'.repeat(121);
    const NO_LIMITE = 'a'.repeat(120);
    const pessoa = { nome: 'Ana', sobrenome: 'Souza' };

    it('should register a 120 character name and refuse a longer one, saving nothing', async () => {
      const contas = banco.linhas(User).length;
      const corpo = { email: 'longo@ged.local', pessoaFisica: pessoa };

      await http('post', '/users', { ...corpo, name: LONGO }).expect(400);
      await http('post', '/users', { ...corpo, name: 'Ana Souza', pessoaFisica: { ...pessoa, nome: LONGO } }).expect(400);
      await http('post', '/users', { ...corpo, name: 'Ana Souza', pessoaFisica: { ...pessoa, sobrenome: LONGO } }).expect(400);
      expect(banco.linhas(User)).toHaveLength(contas);
      expect(pessoas()).toEqual([]);

      await http('post', '/users', { ...corpo, name: NO_LIMITE }).expect(201);
    });

    it('should refuse a longer name when editing', async () => {
      await http('patch', `/users/${ANA}`, { name: LONGO }).expect(400);
      await http('post', `/users/${ANA}/physical-person`, { ...pessoa, nome: LONGO }).expect(400);
      await http('post', `/users/${ANA}/physical-person`, pessoa).expect(201);
      await http('patch', `/users/${ANA}/physical-person`, { nome: LONGO }).expect(400);
      await http('patch', `/users/${ANA}/physical-person`, { sobrenome: LONGO }).expect(400);

      expect(pessoas().map(({ nome, sobrenome }) => [nome, sobrenome])).toEqual([['Ana', 'Souza']]);
    });
  });

  describe('dados pessoais de um usuário', () => {
    const rota = (userId: string) => `/users/${userId}/physical-person`;

    it('should create, read and edit a person without CPF', async () => {
      await http('post', rota(ANA), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await http('post', rota(BIA), { nome: 'Bia', sobrenome: 'Lima' }).expect(201);
      await http('patch', rota(ANA), { nome: 'Aline', cpf: '' }).expect(200);

      const { body } = await http('get', rota(ANA)).expect(200);
      expect(body.data).toEqual({
        id: expect.any(String), userId: ANA, nome: 'Aline', sobrenome: 'Souza', cpf: null, createdAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('should add, keep and remove the CPF when editing', async () => {
      await http('post', rota(ANA), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      const cpfDepoisDe = async (dados: object): Promise<unknown> =>
        (await http('patch', rota(ANA), dados).expect(200)).body.data.cpf;

      expect(await cpfDepoisDe({ cpf: '529.982.247-25' })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ nome: 'Aline' })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ cpf: CPF_ANA })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ cpf: null })).toBeNull();
    });

    it('should refuse an invalid CPF or the one of another person when editing', async () => {
      await http('post', rota(ANA), { nome: 'Ana', sobrenome: 'Souza', cpf: CPF_ANA }).expect(201);
      await http('post', rota(BIA), { nome: 'Bia', sobrenome: 'Lima', cpf: CPF_BIA }).expect(201);

      await http('patch', rota(BIA), { cpf: '12345678901' }).expect(400);
      await http('patch', rota(BIA), { cpf: CPF_ANA }).expect(409);
      expect(pessoas().map(({ cpf }) => cpf)).toEqual([CPF_ANA, CPF_BIA]);
    });

    it.each([{ dataNascimento: '1990-05-15' }, { sexo: 'F' }])('should not take %j', async (retirado) => {
      await http('post', rota(ANA), { nome: 'Ana', sobrenome: 'Souza', ...retirado }).expect(400);
      await http('post', rota(ANA), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await http('patch', rota(ANA), retirado).expect(400);
    });
  });

  describe('quem abre os dados pessoais', () => {
    const NOME = { nome: 'Ana', sobrenome: 'Souza' };
    const ENDERECO = {
      tipo: 'RESIDENCIAL', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'São Paulo', estado: 'SP', cep: '01310100',
    };
    const TELEFONE = { tipo: 'CELULAR', numero: '11999990000' };
    const rota = (userId: string) => `/users/${userId}/physical-person`;

    /** Tudo o que se pode fazer com os dados de `alvo`, com o que cada pedido respondeu. */
    const tudo = async (quem: string, alvo: string): Promise<number[]> => {
      const endereco = banco.inserir(Address, { pessoaFisicaId: `pf-${alvo}`, tipo: 'RESIDENCIAL' });
      const telefone = banco.inserir(Phone, { pessoaFisicaId: `pf-${alvo}`, tipo: 'CELULAR' });
      const pedidos: [Metodo, string, object?][] = [
        ['get', ''],
        ['patch', '', { nome: 'Aline' }],
        ['get', '/addresses'],
        ['post', '/addresses', ENDERECO],
        ['patch', `/addresses/${endereco.id}`, { numero: '11' }],
        ['delete', `/addresses/${endereco.id}`],
        ['get', '/phones'],
        ['post', '/phones', TELEFONE],
        ['patch', `/phones/${telefone.id}`, { numero: '11888880000' }],
        ['delete', `/phones/${telefone.id}`],
      ];
      const respostas: number[] = [];
      for (const [metodo, caminho, corpo] of pedidos) {
        respostas.push((await pedir(quem, metodo, `${rota(alvo)}${caminho}`, corpo)).status);
      }
      return respostas;
    };

    const ACEITOS = [200, 200, 200, 201, 200, 204, 200, 201, 200, 204];
    const todos = (status: number) => ACEITOS.map(() => status);
    const comDados = (userId: string, dados: Partial<PhysicalPerson> = {}) =>
      banco.inserir(PhysicalPerson, { id: `pf-${userId}`, userId, ...NOME, cpf: null, ...dados });

    it.each([
      ['the person', ANA],
      ['who manages usuários e perfis', GERENTE],
      ['the Super Admin', SYSTA],
    ])('should open every one of them to %s', async (_caso, quem) => {
      comDados(ANA);

      expect(await tudo(quem, ANA)).toEqual(ACEITOS);
    });

    it('should let the Super Admin and who manages usuários e perfis register the dados of someone', async () => {
      await pedir(SYSTA, 'post', rota(ANA), { ...NOME, cpf: CPF_ANA }).expect(201);
      await pedir(GERENTE, 'post', rota(BIA), { ...NOME, cpf: CPF_BIA }).expect(201);
    });

    it('should refuse anyone else the same way, whether or not there is something to see', async () => {
      const ninguem = '00000000-0000-4000-8000-0000000000c1';
      comDados(BIA);

      expect(await tudo(ANA, BIA)).toEqual(todos(403));
      expect(await tudo(ANA, GERENTE)).toEqual(todos(403));
      expect(await tudo(ANA, SYSTA)).toEqual(todos(403));
      expect(await tudo(ANA, ninguem)).toEqual(todos(403));
      await pedir(ANA, 'post', rota(GERENTE), NOME).expect(403);
    });

    it('should hide the dados of the Super Admin from who is not one', async () => {
      comDados(SYSTA);

      expect(await tudo(GERENTE, SYSTA)).toEqual(todos(404));
      await pedir(GERENTE, 'post', rota(SYSTA), NOME).expect(404);
    });

    it('should answer 404 to who manages usuários for someone who does not exist, and 400 for an invalid id', async () => {
      await pedir(GERENTE, 'post', rota('00000000-0000-4000-8000-0000000000c1'), NOME).expect(404);
      await pedir(GERENTE, 'get', rota('ana')).expect(400);
    });

    it('should let the person register and edit their own dados, but never the CPF', async () => {
      await pedir(ANA, 'post', rota(ANA), { ...NOME, cpf: CPF_ANA }).expect(403);
      await pedir(ANA, 'post', rota(ANA), NOME).expect(201);

      const { body } = await pedir(ANA, 'patch', rota(ANA), { cpf: CPF_ANA }).expect(403);

      expect(body.error.message).toBe('Só quem gerencia usuários e perfis altera o CPF');
      expect(pessoas().map(({ cpf }) => cpf)).toEqual([null]);
    });

    it('should let the person neither change nor remove their CPF, but send it back as it is', async () => {
      comDados(ANA, { cpf: CPF_ANA });

      await pedir(ANA, 'patch', rota(ANA), { cpf: CPF_BIA }).expect(403);
      await pedir(ANA, 'patch', rota(ANA), { nome: 'Aline', cpf: null }).expect(403);
      await pedir(ANA, 'patch', rota(ANA), { nome: 'Aline', cpf: '529.982.247-25' }).expect(200);

      expect(pessoas()).toMatchObject([{ nome: 'Aline', cpf: CPF_ANA }]);
    });

    it('should let who manages usuários e perfis change any CPF, their own included', async () => {
      comDados(ANA);
      comDados(GERENTE);

      await pedir(GERENTE, 'patch', rota(ANA), { cpf: CPF_ANA }).expect(200);
      await pedir(GERENTE, 'patch', rota(GERENTE), { cpf: CPF_BIA }).expect(200);
      await pedir(GERENTE, 'patch', rota(ANA), { cpf: null }).expect(200);

      expect(pessoas().map(({ cpf }) => cpf)).toEqual([null, CPF_BIA]);
    });
  });
});
