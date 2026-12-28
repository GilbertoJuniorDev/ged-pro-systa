import { Test, type TestingModule } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { getDataSourceToken } from '@nestjs/typeorm';
import { PhysicalPerson, type User } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { PhysicalPersonController } from '@/modules/physical-person/physical-person.controller';
import {
  ADDRESS_REPOSITORY,
  PHONE_REPOSITORY,
  PHYSICAL_PERSON_REPOSITORY,
  PhysicalPersonService,
} from '@/modules/physical-person/physical-person.service';
import type { IPhysicalPersonRepository } from '@/modules/physical-person/interfaces/physical-person-repository.interface';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserWithDepartmentsUseCase } from '@/modules/users/use-cases/update-user-with-departments.use-case';
import { UsersController } from '@/modules/users/users.controller';
import { UsersService } from '@/modules/users/users.service';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const CPF_ANA = '52998224725';
const CPF_BIA = '39053344705';

type Pessoa = Pick<PhysicalPerson, 'id' | 'userId' | 'nome' | 'sobrenome' | 'cpf' | 'createdAt'>;

describe('Dados pessoais (integration)', () => {
  let app: INestApplication;
  let token: string;
  let pessoas: Pessoa[];
  let usuarios: Partial<User>[];

  function gravar(dados: Partial<Pessoa>): Pessoa {
    const pessoa = { ...dados, id: `pf-${pessoas.length + 1}`, createdAt: new Date('2026-01-01') } as Pessoa;
    pessoas.push(pessoa);
    return pessoa;
  }

  // Iguala nulo a nulo, ao contrário do Postgres: procurar por "sem CPF" acharia outra pessoa.
  const repositorio = {
    findByUserId: (userId: string) => Promise.resolve(pessoas.find((p) => p.userId === userId) ?? null),
    findById: (id: string) => Promise.resolve(pessoas.find((p) => p.id === id) ?? null),
    findByCpf: (cpf: string) => Promise.resolve(pessoas.find((p) => p.cpf === cpf) ?? null),
    create: (dados: Partial<Pessoa>) => Promise.resolve(gravar(dados)),
    update: (id: string, dados: Partial<Pessoa>) => {
      const pessoa = pessoas.find((p) => p.id === id);
      const informados = Object.entries(dados).filter(([, valor]) => valor !== undefined);
      return Promise.resolve(Object.assign(pessoa ?? {}, Object.fromEntries(informados)));
    },
  } as unknown as IPhysicalPersonRepository;

  const manager = {
    findOne: (entidade: unknown, { where }: { where: { email?: string; cpf?: string } }) =>
      Promise.resolve(
        (entidade === PhysicalPerson
          ? pessoas.find((p) => p.cpf === where.cpf)
          : usuarios.find((u) => u.email === where.email)) ?? null,
      ),
    create: (_entidade: unknown, dados: unknown) => dados,
    save: (entidade: unknown, dados: Partial<Pessoa> & Partial<User>) => {
      if (entidade === PhysicalPerson) return Promise.resolve(gravar(dados));
      const usuario = { ...dados, id: `user-${usuarios.length + 1}` };
      usuarios.push(usuario);
      return Promise.resolve(usuario);
    },
  };

  const http = (metodo: 'get' | 'post' | 'patch', caminho: string, corpo?: object) =>
    request(app.getHttpServer())[metodo](caminho).set('Authorization', `Bearer ${token}`).send(corpo);

  const cadastrar = (email: string, pessoaFisica: object) =>
    http('post', '/users', { name: 'Ana Souza', email, password: 'Senha-Teste-1', pessoaFisica });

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
        { provide: PHYSICAL_PERSON_REPOSITORY, useValue: repositorio },
        { provide: ADDRESS_REPOSITORY, useValue: {} },
        { provide: PHONE_REPOSITORY, useValue: {} },
        CreateUserWithProfileUseCase,
        {
          provide: getDataSourceToken(),
          useValue: { transaction: (executar: (m: unknown) => unknown) => executar(manager) },
        },
        { provide: UsersService, useValue: {} },
        { provide: UpdateUserWithDepartmentsUseCase, useValue: {} },
        { provide: UserDepartmentsService, useValue: { findByUserId: () => Promise.resolve([]) } },
        { provide: AuditLogsService, useValue: { log: () => Promise.resolve() } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        RolesGuard,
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
    token = moduleRef.get(JwtService).sign({ sub: 'admin', email: 'admin@ged.local', role: 'ADMIN' });
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    pessoas = [];
    usuarios = [];
  });

  describe('cadastro de usuário', () => {
    it('should create several people without CPF, absent, null or blank', async () => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await cadastrar('b@ged.local', { nome: 'Bia', sobrenome: 'Souza', cpf: null }).expect(201);
      await cadastrar('c@ged.local', { nome: 'Caio', sobrenome: 'Souza', cpf: ' ' }).expect(201);

      expect(pessoas.map(({ nome, cpf }) => [nome, cpf])).toEqual([['Ana', null], ['Bia', null], ['Caio', null]]);
    });

    it('should store only the digits of the CPF and refuse it for another person', async () => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', cpf: '529.982.247-25' }).expect(201);
      const { body } = await cadastrar('b@ged.local', { nome: 'Bia', sobrenome: 'Lima', cpf: CPF_ANA }).expect(409);

      expect(body.error.message).toBe('CPF já cadastrado');
      expect(pessoas.map(({ cpf }) => cpf)).toEqual([CPF_ANA]);
    });

    it.each(['12345678901', '11111111111', '5299822472', '---'])('should refuse the invalid CPF %s', async (cpf) => {
      const { body } = await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', cpf }).expect(400);

      expect(JSON.stringify(body.error)).toContain('CPF inválido');
      expect(pessoas).toEqual([]);
    });

    it.each([{ dataNascimento: '1990-05-15' }, { sexo: 'F' }])('should not take %j', async (retirado) => {
      await cadastrar('a@ged.local', { nome: 'Ana', sobrenome: 'Souza', ...retirado }).expect(400);
    });
  });

  describe('dados pessoais de um usuário', () => {
    const rota = (userId: string) => `/users/${userId}/physical-person`;

    it('should create, read and edit a person without CPF', async () => {
      await http('post', rota('u1'), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await http('post', rota('u2'), { nome: 'Bia', sobrenome: 'Lima' }).expect(201);
      await http('patch', rota('u1'), { nome: 'Aline', cpf: '' }).expect(200);

      const { body } = await http('get', rota('u1')).expect(200);
      expect(body.data).toEqual({
        id: 'pf-1', userId: 'u1', nome: 'Aline', sobrenome: 'Souza', cpf: null, createdAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('should add, keep and remove the CPF when editing', async () => {
      await http('post', rota('u1'), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      const cpfDepoisDe = async (dados: object): Promise<unknown> =>
        (await http('patch', rota('u1'), dados).expect(200)).body.data.cpf;

      expect(await cpfDepoisDe({ cpf: '529.982.247-25' })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ nome: 'Aline' })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ cpf: CPF_ANA })).toBe(CPF_ANA);
      expect(await cpfDepoisDe({ cpf: null })).toBeNull();
    });

    it('should refuse an invalid CPF or the one of another person when editing', async () => {
      await http('post', rota('u1'), { nome: 'Ana', sobrenome: 'Souza', cpf: CPF_ANA }).expect(201);
      await http('post', rota('u2'), { nome: 'Bia', sobrenome: 'Lima', cpf: CPF_BIA }).expect(201);

      await http('patch', rota('u2'), { cpf: '12345678901' }).expect(400);
      await http('patch', rota('u2'), { cpf: CPF_ANA }).expect(409);
      expect(pessoas.map(({ cpf }) => cpf)).toEqual([CPF_ANA, CPF_BIA]);
    });

    it.each([{ dataNascimento: '1990-05-15' }, { sexo: 'F' }])('should not take %j', async (retirado) => {
      await http('post', rota('u1'), { nome: 'Ana', sobrenome: 'Souza', ...retirado }).expect(400);
      await http('post', rota('u1'), { nome: 'Ana', sobrenome: 'Souza' }).expect(201);
      await http('patch', rota('u1'), retirado).expect(400);
    });
  });
});
