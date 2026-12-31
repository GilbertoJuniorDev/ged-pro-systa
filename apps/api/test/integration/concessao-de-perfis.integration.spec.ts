import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Company, Department, Perfil, RefreshToken, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, type CodigoPermissao, type Escopo } from '@ged/types';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { ConvitesService } from '@/modules/convites/convites.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { EditarPerfisService } from '@/modules/perfis/edicao/editar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { PerfisController } from '@/modules/perfis/perfis.controller';
import { PerfisRepository } from '@/modules/perfis/perfis.repository';
import { PERFIL_REPOSITORY, PerfisService } from '@/modules/perfis/perfis.service';
import { UserDepartmentsRepository } from '@/modules/user-departments/user-departments.repository';
import {
  USER_DEPARTMENT_REPOSITORY,
  UserDepartmentsService,
} from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersController } from '@/modules/users/users.controller';
import { UsersRepository } from '@/modules/users/users.repository';
import { USER_REPOSITORY, UsersService } from '@/modules/users/users.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

const ADMINISTRADOR: CodigoPermissao[] = [
  'GERENCIAR_USUARIOS_PERFIS', 'GERENCIAR_DEPARTAMENTOS', 'EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO',
  'GERENCIAR_CLASSIFICACAO', 'GERENCIAR_ENDERECAMENTO_TIPOS', 'ACESSAR_TODOS_DEPARTAMENTOS', 'CONSULTAR_AUDITORIA',
];
const GESTOR: CodigoPermissao[] = [
  'VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'GERENCIAR_ARQUIVOS',
  'EXCLUIR', 'GERENCIAR_LIXEIRA', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO',
];

// Só os dados são simulados: quem pode conceder o quê é a decisão de produção.
describe('Dar perfis às pessoas (integration)', () => {
  let app: INestApplication;
  const banco = new BancoFalso();
  const auditoria = jest.fn();
  const temRegistros = jest.fn().mockResolvedValue(false);

  let fin: Department;
  let rh: Department;
  let administrador: Perfil;
  let auditor: Perfil;
  let gestor: Perfil;
  let consulta: Perfil;
  let comSigilosos: Perfil;
  let systa: User;
  let ada: User;
  let ana: User;

  const perfil = (nome: string, escopo: Escopo, permissoes: CodigoPermissao[], id?: string) =>
    banco.inserir(Perfil, { ...(id && { id }), nome, escopo, permissoes, descricao: null });

  const pessoa = (name: string, dados: Partial<User> = {}) =>
    banco.inserir(User, {
      name, email: `${name.toLowerCase()}@ged.local`, isActive: true, perfilEmpresaId: null, ...dados,
    });

  const vincular = (usuario: User, departamento: Department, dado: Perfil) =>
    banco.inserir(UserDepartment, { usuarioId: usuario.id, departamentoId: departamento.id, perfilId: dado.id });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [UsersController, PerfisController],
      providers: [
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        ...[User, UserDepartment, Perfil, RefreshToken].map((entidade) => ({
          provide: getRepositoryToken(entidade),
          useValue: banco.repositorio<object>(entidade),
        })),
        { provide: USER_REPOSITORY, useClass: UsersRepository },
        { provide: USER_DEPARTMENT_REPOSITORY, useClass: UserDepartmentsRepository },
        { provide: PERFIL_REPOSITORY, useClass: PerfisRepository },
        {
          provide: AuditLogsService,
          useValue: { log: auditoria, hasLogsByUser: temRegistros },
        },
        { provide: ConvitesService, useValue: { enviar: () => Promise.resolve(true) } },
        UsersService, UserDepartmentsService, PerfisService, DarPerfisService, EditarPerfisService, MudancaDeContasService,
        CreateUserWithProfileUseCase, UpdateUserUseCase, ContaAtualService, JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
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
    auditoria.mockReset().mockResolvedValue(undefined);
    fin = banco.inserir(Department, { nome: 'Financeiro', sigla: 'FIN', isActive: true });
    rh = banco.inserir(Department, { nome: 'RH', sigla: 'RH', isActive: true });
    administrador = perfil('Administrador', 'EMPRESA', [...ADMINISTRADOR], PERFIL_PRONTO.ADMINISTRADOR);
    auditor = perfil('Auditor', 'EMPRESA', ['CONSULTAR_AUDITORIA'], PERFIL_PRONTO.AUDITOR);
    gestor = perfil('Gestor documental', 'DEPARTAMENTO', [...GESTOR], PERFIL_PRONTO.GESTOR_DOCUMENTAL);
    consulta = perfil('Consulta', 'DEPARTAMENTO', ['VISUALIZAR', 'BAIXAR'], PERFIL_PRONTO.CONSULTA);
    comSigilosos = perfil('Consulta de sigilosos', 'DEPARTAMENTO', ['VISUALIZAR', 'ACESSAR_SIGILOSOS']);
    systa = pessoa('Systa', { superAdmin: true });
    ada = pessoa('Ada', { perfilEmpresaId: administrador.id });
    ana = pessoa('Ana');
  });

  const pedir = (autor: User, metodo: 'get' | 'post' | 'patch' | 'delete', caminho: string, corpo?: object) =>
    request(app.getHttpServer())
      [metodo](caminho)
      .set('Authorization', `Bearer ${app.get(JwtService).sign({ sub: autor.id, email: autor.email, sid: banco.sessaoDe(autor.id) })}`)
      .send(corpo);

  const editar = (autor: User, alvo: User, corpo: object) => pedir(autor, 'patch', `/users/${alvo.id}`, corpo);

  const em = (departamento: Department, dado: Perfil) => ({ departamentoId: departamento.id, perfilId: dado.id });

  const perfisDe = ({ id }: User) => ({
    empresa: banco.linhas(User).find((u) => u.id === id)?.perfilEmpresaId ?? null,
    departamentos: Object.fromEntries(
      banco.linhas(UserDepartment).filter((v) => v.usuarioId === id).map((v) => [v.departamentoId, v.perfilId]),
    ),
  });

  // Uma Administradora a quem a Systa tirou "Acessar todos os departamentos".
  const semTodosOsDepartamentos = () => {
    administrador.permissoes = ADMINISTRADOR.filter((p) => p !== 'ACESSAR_TODOS_DEPARTAMENTOS');
  };

  describe('cadastro e edição', () => {
    it('should register a person with a perfil da empresa and one in each departamento', async () => {
      const { body } = await pedir(ada, 'post', '/users', {
        name: 'Bia Lima', email: 'bia@ged.local',
        pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' },
        perfilEmpresaId: auditor.id,
        departamentos: [em(fin, gestor), em(rh, consulta)],
      }).expect(201);

      expect(body.data).toMatchObject({
        name: 'Bia Lima',
        superAdmin: false,
        perfilEmpresa: { id: auditor.id, nome: 'Auditor' },
        departamentos: [
          { departamentoId: fin.id, perfil: { id: gestor.id, nome: 'Gestor documental' } },
          { departamentoId: rh.id, perfil: { id: consulta.id, nome: 'Consulta' } },
        ],
      });
    });

    it('should register a person without any perfil', async () => {
      const { body } = await pedir(ada, 'post', '/users', {
        name: 'Bia Lima', email: 'bia@ged.local',
        pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' },
      }).expect(201);

      expect(body.data).toMatchObject({ perfilEmpresa: null, departamentos: [] });
    });

    it('should leave nobody registered when one of the perfis is refused', async () => {
      await pedir(ada, 'post', '/users', {
        name: 'Bia Lima', email: 'bia@ged.local',
        pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' },
        departamentos: [em(fin, comSigilosos)],
      }).expect(403);

      expect(banco.linhas(User).map((u) => u.name)).toEqual(['Systa', 'Ada', 'Ana']);
    });

    it('should add, change and remove departamentos in one save', async () => {
      const jur = banco.inserir(Department, { nome: 'Jurídico', sigla: 'JUR', isActive: true });
      vincular(ana, fin, consulta);
      vincular(ana, rh, consulta);

      await editar(ada, ana, { departamentos: [em(fin, gestor), em(jur, consulta)] }).expect(200);

      expect(perfisDe(ana).departamentos).toEqual({ [fin.id]: gestor.id, [jur.id]: consulta.id });
    });

    it('should keep every perfil when only the name changes', async () => {
      ana.perfilEmpresaId = auditor.id;
      vincular(ana, fin, gestor);

      const { body } = await editar(ada, ana, { name: 'Ana Lima' }).expect(200);

      expect(body.data).toMatchObject({ name: 'Ana Lima', perfilEmpresa: { nome: 'Auditor' } });
      expect(perfisDe(ana)).toEqual({ empresa: auditor.id, departamentos: { [fin.id]: gestor.id } });
    });

    it.each([
      ['an unknown perfil da empresa', () => ({ perfilEmpresaId: 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11' })],
      ['a perfil do departamento as the one da empresa', () => ({ perfilEmpresaId: consulta.id })],
      ['a perfil da empresa in a departamento', () => ({ departamentos: [em(fin, auditor)] })],
      ['an unknown departamento', () => ({ departamentos: [{ departamentoId: 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11', perfilId: consulta.id }] })],
      ['a departamento without perfil', () => ({ departamentos: [{ departamentoId: fin.id }] })],
      ['the same departamento twice', () => ({ departamentos: [em(fin, consulta), em(fin, gestor)] })],
      ['a papel', () => ({ role: 'ADMIN' })],
      ['Super Admin', () => ({ superAdmin: true })],
      ['the old permissions', () => ({ permissaoIds: [] })],
      ['null in the place of the departamentos', () => ({ departamentos: null })],
      ['null in the place of the name', () => ({ name: null })],
    ])('should refuse %s', async (_caso, corpo) => {
      await editar(systa, ana, corpo()).expect(400);

      expect(perfisDe(ana)).toEqual({ empresa: null, departamentos: {} });
    });
  });

  describe('contas', () => {
    const nova = { name: 'Bia Lima', email: 'bia@ged.local', pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' } };

    it('should refuse a person without the dados pessoais', async () => {
      const { pessoaFisica: _sem, ...resto } = nova;

      await pedir(ada, 'post', '/users', resto).expect(400);
    });

    it('should refuse a repeated e-mail or CPF', async () => {
      const cpf = '52998224725';
      await pedir(ada, 'post', '/users', { ...nova, pessoaFisica: { ...nova.pessoaFisica, cpf } }).expect(201);

      const email = await pedir(ada, 'post', '/users', nova).expect(409);
      const doCpf = await pedir(ada, 'post', '/users', {
        ...nova, email: 'caio@ged.local', pessoaFisica: { ...nova.pessoaFisica, cpf },
      }).expect(409);

      expect(email.body.error.message).toBe('E-mail já cadastrado');
      expect(doCpf.body.error.message).toBe('CPF já cadastrado');
    });

    it('should list the people with their perfis, hiding the Super Admin from the others', async () => {
      ana.perfilEmpresaId = auditor.id;
      vincular(ana, fin, gestor);
      const nomes = ({ body }: request.Response) => body.data.map((u: { name: string }) => u.name);

      const daAda = await pedir(ada, 'get', '/users').expect(200);

      expect(nomes(daAda)).toEqual(['Ada', 'Ana']);
      expect(daAda.body.data[1]).toMatchObject({
        perfilEmpresa: { nome: 'Auditor' },
        departamentos: [{ departamentoId: fin.id, perfil: { nome: 'Gestor documental' } }],
      });
      expect(nomes(await pedir(systa, 'get', '/users').expect(200))).toEqual(['Systa', 'Ada', 'Ana']);
    });

    it('should answer 404 for someone who does not exist', async () => {
      const ninguem = { ...ana, id: 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11' };

      await pedir(ada, 'get', `/users/${ninguem.id}`).expect(404);
      await editar(ada, ninguem, { name: 'Ninguém' }).expect(404);
      await pedir(ada, 'patch', `/users/${ninguem.id}/status`, { isActive: false }).expect(404);
      await pedir(ada, 'delete', `/users/${ninguem.id}`).expect(404);
    });

    it('should deactivate a person and end the sessions, and activate again', async () => {
      banco.sessaoDe(ana.id);
      banco.sessaoDe(ada.id);

      const { body } = await pedir(ada, 'patch', `/users/${ana.id}/status`, { isActive: false }).expect(200);
      expect(body.data.isActive).toBe(false);
      expect(banco.linhas(RefreshToken).map((t) => t.userId)).toEqual([ada.id]);

      await pedir(ada, 'patch', `/users/${ana.id}/status`, { isActive: true }).expect(200);
      expect(ana.isActive).toBe(true);
      expect(banco.linhas(RefreshToken)).toHaveLength(1);
    });

    it('should let nobody deactivate or remove themselves', async () => {
      await pedir(ada, 'patch', `/users/${ada.id}/status`, { isActive: false }).expect(400);
      await pedir(ada, 'delete', `/users/${ada.id}`).expect(400);

      expect(banco.linhas(User)).toHaveLength(3);
    });

    it('should let nobody deactivate or remove a Super Admin, who does not exist for the others', async () => {
      const outra = pessoa('Outra', { superAdmin: true });

      for (const isActive of [false, true]) {
        const { body } = await pedir(ada, 'patch', `/users/${systa.id}/status`, { isActive }).expect(404);
        expect(body.error.message).toBe('Usuário não encontrado');
      }
      await pedir(ada, 'delete', `/users/${systa.id}`).expect(404);

      await pedir(systa, 'patch', `/users/${outra.id}/status`, { isActive: false }).expect(400);
      await pedir(systa, 'delete', `/users/${outra.id}`).expect(400);
      expect(banco.linhas(User).filter((u) => u.isActive)).toHaveLength(4);
    });

    it('should let only a Super Admin read or change the account of one', async () => {
      const outra = pessoa('Outra', { superAdmin: true });

      await pedir(ada, 'get', `/users/${systa.id}`).expect(404);
      for (const corpo of [{}, { name: 'Outro nome' }, { departamentos: [] }, { perfilEmpresaId: auditor.id }]) {
        const { body } = await editar(ada, systa, corpo).expect(404);
        expect(body.error.message).toBe('Usuário não encontrado');
      }
      expect(banco.linhas(User).find((u) => u.id === systa.id)?.name).toBe('Systa');

      await pedir(systa, 'get', `/users/${outra.id}`).expect(200);
      await editar(systa, outra, { name: 'Systa Suporte' }).expect(200);
    });

    describe('agir na conta de outra pessoa', () => {
      const ativar = (autor: User, isActive: boolean) =>
        pedir(autor, 'patch', `/users/${ana.id}/status`, { isActive });
      const excluir = (autor: User) => pedir(autor, 'delete', `/users/${ana.id}`);
      const estaAtiva = () => banco.linhas(User).find((u) => u.id === ana.id)?.isActive;

      it('should require every permission of the perfis the person has in each departamento', async () => {
        vincular(ana, rh, consulta);
        vincular(ana, fin, comSigilosos);

        const { body } = await excluir(ada).expect(403);

        expect(body.error.message).toBe(
          'Você não pode agir na conta de Ana, que tem permissões que você não tem: "Acessar sigilosos".',
        );
        ana.isActive = false;
        await ativar(ada, true).expect(403);
        expect(estaAtiva()).toBe(false);
      });

      it('should not count Acessar sigilosos to deactivate, which gives nobody access', async () => {
        vincular(ana, fin, comSigilosos);

        await ativar(ada, false).expect(200);

        expect(estaAtiva()).toBe(false);
      });

      it('should still count the other permissions to deactivate, and name only those', async () => {
        semTodosOsDepartamentos();
        vincular(ana, fin, comSigilosos);

        const { body } = await ativar(ada, false).expect(403);

        expect(body.error.message).toBe(
          'Você não pode agir na conta de Ana, que tem permissões que você não tem: "Visualizar".',
        );
        expect(estaAtiva()).toBe(true);
      });

      it('should require the permissions in the same departamento, and not in another one', async () => {
        semTodosOsDepartamentos();
        vincular(ada, rh, gestor);
        vincular(ada, fin, consulta);
        const dela = vincular(ana, fin, gestor);

        await ativar(ada, false).expect(403);

        dela.departamentoId = rh.id;
        await ativar(ada, false).expect(200);
      });

      it('should require the permissions of the perfil da empresa the person has', async () => {
        administrador.permissoes = ADMINISTRADOR.filter((p) => p !== 'CONSULTAR_AUDITORIA');
        ana.perfilEmpresaId = auditor.id;

        await ativar(ada, false).expect(403);
        await excluir(ada).expect(403);
      });

      it('should let the Super Admin act on anyone', async () => {
        vincular(ana, fin, comSigilosos);

        await ativar(systa, false).expect(200);
        await excluir(systa).expect(204);
      });
    });

    it('should refuse an id that is not a UUID', async () => {
      const invalida = { ...ana, id: 'ana' };

      await pedir(ada, 'get', '/users/ana').expect(400);
      await editar(ada, invalida, { name: 'Ana Lima' }).expect(400);
      await pedir(ada, 'patch', '/users/ana/status', { isActive: false }).expect(400);
      await pedir(ada, 'delete', '/users/ana').expect(400);
    });

    it('should remove only a person without records in the Auditoria', async () => {
      temRegistros.mockResolvedValueOnce(true);
      await pedir(ada, 'delete', `/users/${ana.id}`).expect(400);

      await pedir(ada, 'delete', `/users/${ana.id}`).expect(204);
      expect(banco.linhas(User).map((u) => u.name)).toEqual(['Systa', 'Ada']);
    });
  });

  describe('quem concede', () => {
    it('should let nobody change their own perfis, not even add a departamento', async () => {
      vincular(ada, fin, consulta);

      await editar(ada, ada, { perfilEmpresaId: null }).expect(403);
      await editar(ada, ada, { perfilEmpresaId: auditor.id }).expect(403);
      await editar(ada, ada, { departamentos: [] }).expect(403);
      await editar(ada, ada, { departamentos: [em(fin, consulta), em(rh, consulta)] }).expect(403);
      await editar(ada, ada, { departamentos: [em(fin, gestor)] }).expect(403);

      expect(perfisDe(ada)).toEqual({ empresa: administrador.id, departamentos: { [fin.id]: consulta.id } });
    });

    it('should let a person change their own name, sending back the perfis as they are', async () => {
      await editar(ada, ada, { name: 'Ada Souza', perfilEmpresaId: administrador.id, departamentos: [] }).expect(200);

      expect(banco.linhas(User).find((u) => u.id === ada.id)?.name).toBe('Ada Souza');
    });

    it('should let an Administrador make and unmake another one', async () => {
      const { body } = await editar(ada, ana, { perfilEmpresaId: administrador.id }).expect(200);
      expect(body.data.superAdmin).toBe(false);
      await pedir(ana, 'get', '/users').expect(200);

      await editar(ada, ana, { perfilEmpresaId: null }).expect(200);
      await pedir(ana, 'get', '/users').expect(403);
    });

    it('should grant in every departamento to who reaches all of them, except Acessar sigilosos', async () => {
      await editar(ada, ana, { departamentos: [em(fin, gestor), em(rh, gestor)] }).expect(200);

      const { body } = await editar(ada, ana, { departamentos: [em(fin, comSigilosos)] }).expect(403);

      expect(body.error.message).toBe(
        'Você não pode dar nem retirar o perfil "Consulta de sigilosos" em Financeiro: não tem "Acessar sigilosos".',
      );
      expect(perfisDe(ana).departamentos).toEqual({ [fin.id]: gestor.id, [rh.id]: gestor.id });
    });

    it('should require every permission of the perfil in that departamento, and not in another one', async () => {
      semTodosOsDepartamentos();
      vincular(ada, fin, gestor);
      vincular(ada, rh, consulta);

      await editar(ada, ana, { departamentos: [em(fin, gestor), em(rh, consulta)] }).expect(200);
      await editar(ada, ana, { departamentos: [em(fin, gestor), em(rh, gestor)] }).expect(403);

      expect(perfisDe(ana).departamentos).toEqual({ [fin.id]: gestor.id, [rh.id]: consulta.id });
    });

    it('should name what is missing in the words of the RED, and say where a hidden permission is valid', async () => {
      banco.inserir(Company, { modoUso: 'RED' });
      semTodosOsDepartamentos();
      vincular(ada, fin, consulta);
      const aprovacao = perfil('Aprovação', 'DEPARTAMENTO', ['VISUALIZAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO']);

      const { body } = await editar(ada, ana, { departamentos: [em(fin, aprovacao)] }).expect(403);

      expect(body.error.message).toBe(
        'Você não pode dar nem retirar o perfil "Aprovação" em Financeiro: não tem "Definir categoria", "Aprovar exclusão (só no GED)".',
      );
    });

    it('should require the permissions of the perfil being taken away as well', async () => {
      vincular(ana, fin, comSigilosos);

      await editar(ada, ana, { departamentos: [] }).expect(403);
      await editar(ada, ana, { departamentos: [em(fin, consulta)] }).expect(403);
      expect(perfisDe(ana).departamentos).toEqual({ [fin.id]: comSigilosos.id });

      await editar(ada, ana, { departamentos: [em(fin, comSigilosos), em(rh, consulta)] }).expect(200);
      await editar(systa, ana, { departamentos: [] }).expect(200);
    });

    it('should require the permissions of a perfil da empresa', async () => {
      administrador.permissoes = ADMINISTRADOR.filter((p) => p !== 'CONSULTAR_AUDITORIA');

      await editar(ada, ana, { perfilEmpresaId: auditor.id }).expect(403);
      ana.perfilEmpresaId = auditor.id;
      await editar(ada, ana, { perfilEmpresaId: null }).expect(403);
    });

    it('should let the Super Admin grant any perfil', async () => {
      await editar(systa, ana, { perfilEmpresaId: administrador.id, departamentos: [em(fin, comSigilosos)] }).expect(200);

      expect(perfisDe(ana)).toEqual({ empresa: administrador.id, departamentos: { [fin.id]: comSigilosos.id } });
    });

    it('should never turn anyone into Super Admin, nor give perfis to one', async () => {
      await editar(systa, ana, { superAdmin: true }).expect(400);
      await editar(systa, ana, { role: 'SUPER_ADMIN' }).expect(400);
      const outra = pessoa('Outra', { superAdmin: true });

      await editar(systa, outra, { perfilEmpresaId: auditor.id }).expect(400);
      await editar(systa, outra, { departamentos: [em(fin, consulta)] }).expect(400);

      expect(perfisDe(outra)).toEqual({ empresa: null, departamentos: {} });
    });

    it('should refuse who does not manage users', async () => {
      ana.perfilEmpresaId = auditor.id;
      vincular(ana, fin, gestor);
      const bia = pessoa('Bia');

      await editar(ana, bia, { departamentos: [em(fin, consulta)] }).expect(403);
    });
  });

  describe('sempre resta um Administrador ativo', () => {
    it.each([
      ['taking the perfil away', () => editar(systa, ada, { perfilEmpresaId: null })],
      ['exchanging the perfil', () => editar(systa, ada, { perfilEmpresaId: auditor.id })],
      ['deactivating', () => pedir(systa, 'patch', `/users/${ada.id}/status`, { isActive: false })],
      ['removing the person', () => pedir(systa, 'delete', `/users/${ada.id}`)],
    ])('should refuse %s when it is the last one', async (_caso, pedido) => {
      pessoa('Inativa', { perfilEmpresaId: administrador.id, isActive: false });
      pessoa('Convidada', { perfilEmpresaId: administrador.id, convitePendente: true });

      const { body } = await pedido().expect(409);

      expect(body.error.message).toContain('Administrador ativo');
      expect(banco.linhas(User).find((u) => u.id === ada.id)).toMatchObject({
        isActive: true,
        perfilEmpresaId: administrador.id,
      });
    });

    it.each([
      ['taking the perfil away', () => editar(systa, ada, { perfilEmpresaId: null }).expect(200)],
      ['deactivating', () => pedir(systa, 'patch', `/users/${ada.id}/status`, { isActive: false }).expect(200)],
      ['removing the person', () => pedir(systa, 'delete', `/users/${ada.id}`).expect(204)],
    ])('should allow %s while another one remains', async (_caso, pedido) => {
      pessoa('Bia', { perfilEmpresaId: administrador.id });

      await pedido();
    });

    it('should not stop a new installation, which has no Administrador yet', async () => {
      ada.perfilEmpresaId = null;

      await pedir(systa, 'patch', `/users/${ana.id}/status`, { isActive: false }).expect(200);
    });
  });

  describe('GET /perfis/concessao', () => {
    it('should say what is missing for each perfil the person cannot grant', async () => {
      semTodosOsDepartamentos();
      vincular(ada, rh, consulta);

      const { body } = await pedir(ada, 'get', '/perfis/concessao').expect(200);

      expect(body.data.empresa).toEqual({});
      expect(body.data.departamentos).toEqual({
        [rh.id]: {
          [gestor.id]: GESTOR.filter((p) => p !== 'VISUALIZAR' && p !== 'BAIXAR'),
          [comSigilosos.id]: ['ACESSAR_SIGILOSOS'],
        },
      });
      expect(body.data.demaisDepartamentos).toEqual({
        [gestor.id]: GESTOR,
        [consulta.id]: ['VISUALIZAR', 'BAIXAR'],
        [comSigilosos.id]: ['VISUALIZAR', 'ACESSAR_SIGILOSOS'],
      });
    });

    it('should leave only Acessar sigilosos out of the reach of an Administrador, and nothing of the Super Admin', async () => {
      const daAda = await pedir(ada, 'get', '/perfis/concessao').expect(200);
      expect(daAda.body.data).toEqual({
        empresa: {},
        departamentos: {},
        demaisDepartamentos: { [comSigilosos.id]: ['ACESSAR_SIGILOSOS'] },
      });

      const daSysta = await pedir(systa, 'get', '/perfis/concessao').expect(200);
      expect(daSysta.body.data).toEqual({ empresa: {}, departamentos: {}, demaisDepartamentos: {} });
    });
  });

  describe('Auditoria', () => {
    const registros = () =>
      auditoria.mock.calls
        .map(([registro]) => registro)
        .filter(({ acao }) => String(acao).endsWith('_PERFIL'))
        .map(({ acao, usuarioId, entidade, entidadeId, dadosAnteriores, dadosNovos }) => ({
          acao, usuarioId, entidade, entidadeId, dadosAnteriores, dadosNovos,
        }));

    it('should record each perfil given, exchanged and taken away, with the values before and after', async () => {
      vincular(ana, fin, consulta);
      vincular(ana, rh, gestor);

      await editar(ada, ana, { perfilEmpresaId: auditor.id, departamentos: [em(fin, gestor)] }).expect(200);

      const comum = { usuarioId: ada.id, entidade: 'User', entidadeId: ana.id };
      const noFin = { departamentoId: fin.id, departamento: 'Financeiro' };
      const noRh = { departamentoId: rh.id, departamento: 'RH' };
      expect(registros()).toEqual([
        { ...comum, acao: 'CONCEDER_PERFIL', dadosAnteriores: null, dadosNovos: { perfilId: auditor.id, perfil: 'Auditor' } },
        {
          ...comum, acao: 'RETIRAR_PERFIL',
          dadosAnteriores: { perfilId: gestor.id, perfil: 'Gestor documental', ...noRh }, dadosNovos: null,
        },
        {
          ...comum, acao: 'TROCAR_PERFIL',
          dadosAnteriores: { perfilId: consulta.id, perfil: 'Consulta', ...noFin },
          dadosNovos: { perfilId: gestor.id, perfil: 'Gestor documental', ...noFin },
        },
      ]);
    });

    it('should keep the perfis a removed person had', async () => {
      ana.perfilEmpresaId = auditor.id;
      vincular(ana, fin, consulta);
      vincular(ana, rh, gestor);

      await pedir(ada, 'delete', `/users/${ana.id}`).expect(204);

      expect(auditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'DELETAR_USUARIO',
          entidadeId: ana.id,
          dadosAnteriores: {
            id: ana.id, name: 'Ana', email: 'ana@ged.local', isActive: true,
            perfilEmpresa: 'Auditor',
            perfisPorDepartamento: ['Financeiro: Consulta', 'RH: Gestor documental'],
          },
          dadosNovos: null,
        }),
      );
    });

    it('should record who deactivated and who activated a person, with the state before and after', async () => {
      const dados = { id: ana.id, name: 'Ana', email: 'ana@ged.local' };

      for (const isActive of [false, true]) {
        auditoria.mockClear();
        await pedir(ada, 'patch', `/users/${ana.id}/status`, { isActive }).expect(200);

        expect(auditoria.mock.calls).toEqual([
          [
            expect.objectContaining({
              acao: 'ATUALIZAR_USUARIO', usuarioId: ada.id, entidade: 'User', entidadeId: ana.id,
              dadosAnteriores: { ...dados, isActive: !isActive },
              dadosNovos: { ...dados, isActive },
            }),
          ],
        ]);
      }
    });

    it('should record nothing for a person who could not be deactivated', async () => {
      await pedir(ada, 'patch', `/users/${ada.id}/status`, { isActive: false }).expect(400);
      await pedir(ada, 'patch', `/users/${systa.id}/status`, { isActive: false }).expect(404);

      expect(auditoria).not.toHaveBeenCalled();
    });

    it('should record nothing for perfis that stay the same or were refused', async () => {
      vincular(ana, fin, consulta);

      await editar(ada, ana, { name: 'Ana Lima', perfilEmpresaId: null, departamentos: [em(fin, consulta)] }).expect(200);
      await editar(ada, ana, { departamentos: [em(fin, comSigilosos)] }).expect(403);

      expect(registros()).toEqual([]);
    });
  });

  describe('departamento inativo', () => {
    it('should give no new perfil there, neither a first one nor another', async () => {
      vincular(ana, rh, consulta);
      rh.isActive = false;
      fin.isActive = false;

      const primeiro = await editar(ada, ana, { departamentos: [em(rh, consulta), em(fin, consulta)] }).expect(400);
      await editar(ada, ana, { departamentos: [em(rh, gestor)] }).expect(400);

      expect(primeiro.body.error.message).toBe('O departamento Financeiro está inativo e não recebe perfis novos');
      expect(perfisDe(ana).departamentos).toEqual({ [rh.id]: consulta.id });
    });

    it('should keep what was already there, and let it be removed', async () => {
      vincular(ana, rh, consulta);
      rh.isActive = false;

      await editar(ada, ana, { departamentos: [em(rh, consulta), em(fin, consulta)] }).expect(200);
      await editar(ada, ana, { departamentos: [em(fin, consulta)] }).expect(200);

      expect(perfisDe(ana).departamentos).toEqual({ [fin.id]: consulta.id });
    });
  });
});
