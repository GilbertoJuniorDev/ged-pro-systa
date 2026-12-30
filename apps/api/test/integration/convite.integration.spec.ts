import { createHash } from 'crypto';
import { Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import * as request from 'supertest';
import { Department, PasswordResetToken, Perfil, RefreshToken, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, type CodigoPermissao, type Escopo } from '@ged/types';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { configurarHttp } from '@/config/configurar-http';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { AuthService } from '@/modules/auth/auth.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { ConvitesController } from '@/modules/convites/convites.controller';
import { ConvitesService } from '@/modules/convites/convites.service';
import { ErrorLogsService } from '@/modules/error-logs/error-logs.service';
import { MailService } from '@/modules/mail/mail.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { UserDepartmentsRepository } from '@/modules/user-departments/user-departments.repository';
import { USER_DEPARTMENT_REPOSITORY, UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersController } from '@/modules/users/users.controller';
import { UsersRepository } from '@/modules/users/users.repository';
import { USER_REPOSITORY, UsersService } from '@/modules/users/users.service';
import { BancoFalso } from '../fakes/banco.fakes';

const DIA_MS = 24 * 60 * 60 * 1000;
const SENHA = 'Minha-Senha-1';
const BIA = { name: 'Bia Lima', email: 'bia@ged.local', pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' } };

// Do cadastro ao primeiro login com o código de produção. Só o banco e o servidor de e-mail são falsos;
// os pedidos simultâneos se provam no Postgres (`convite.db-spec.ts`).
describe('Convite (integration)', () => {
  let app: NestExpressApplication;
  const banco = new BancoFalso();
  const auditoria = jest.fn();
  const logDeErros = jest.fn();
  const email = { sendConvite: jest.fn(), sendPasswordReset: jest.fn() };

  let administrador: Perfil;
  let ada: User;
  let fin: Department;

  beforeAll(async () => {
    process.env.APP_URL = 'https://ged.exemplo.com';
    const env = {
      JWT_SECRET: 'x'.repeat(32), JWT_REFRESH_SECRET: 'y'.repeat(32), TRUST_PROXY: 0,
      APP_URL: 'https://ged.exemplo.com,https://www.ged.exemplo.com',
    };
    const usuarios = new UsersRepository(banco.repositorio(User));
    // Em produção é um SELECT com a coluna da senha, que o banco falso já devolve.
    usuarios.findByEmail = (endereco) => banco.manager.findOne(User, { where: { email: endereco } });

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }),
        PassportModule,
        JwtModule.register({ secret: env.JWT_SECRET }),
      ],
      controllers: [UsersController, ConvitesController, AuthController],
      providers: [
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        ...[User, UserDepartment, RefreshToken, PasswordResetToken].map((entidade) => ({
          provide: getRepositoryToken(entidade),
          useValue: banco.repositorio<object>(entidade),
        })),
        { provide: USER_REPOSITORY, useValue: usuarios },
        { provide: USER_DEPARTMENT_REPOSITORY, useClass: UserDepartmentsRepository },
        { provide: AuditLogsService, useValue: { log: auditoria, hasLogsByUser: () => Promise.resolve(false) } },
        { provide: ErrorLogsService, useValue: { log: logDeErros } },
        { provide: MailService, useValue: email },
        { provide: ModoUsoService, useValue: { obterModoAtual: () => Promise.resolve({ modoUso: 'GED' }) } },
        AuthService, UsersService, ConvitesService, UserDepartmentsService, DarPerfisService, MudancaDeContasService,
        CreateUserWithProfileUseCase, UpdateUserUseCase, ContaAtualService, JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configurarHttp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const perfil = (nome: string, escopo: Escopo, permissoes: CodigoPermissao[], id?: string) =>
    banco.inserir(Perfil, { ...(id && { id }), nome, escopo, permissoes, descricao: null });

  beforeEach(async () => {
    banco.limpar();
    auditoria.mockReset().mockResolvedValue(undefined);
    logDeErros.mockReset().mockResolvedValue(undefined);
    email.sendConvite.mockReset().mockResolvedValue(undefined);
    email.sendPasswordReset.mockReset().mockResolvedValue(undefined);
    administrador = perfil('Administrador', 'EMPRESA', ['GERENCIAR_USUARIOS_PERFIS'], PERFIL_PRONTO.ADMINISTRADOR);
    fin = banco.inserir(Department, { nome: 'Financeiro', sigla: 'FIN', isActive: true });
    ada = banco.inserir(User, {
      name: 'Ada', email: 'ada@ged.local', role: 'ADMIN', isActive: true, perfilEmpresaId: administrador.id,
      passwordHash: await bcrypt.hash(SENHA, 4),
    });
  });

  const pedir = (metodo: 'get' | 'post' | 'patch' | 'delete', caminho: string, corpo?: object, autor = ada) =>
    request(app.getHttpServer())
      [metodo](caminho)
      .set('Authorization', `Bearer ${app.get(JwtService).sign({ sub: autor.id, email: autor.email, role: 'ADMIN', sid: banco.sessaoDe(autor.id) })}`)
      .send(corpo);
  const semSessao = (caminho: string, corpo: object) => request(app.getHttpServer()).post(caminho).send(corpo);
  const entrar = (endereco: string, password: string) => semSessao('/auth/login', { email: endereco, password });
  const verificar = (codigo: string) => semSessao('/convites/verificar', { codigo });
  const aceitar = (codigo: string, senha = SENHA) => semSessao('/convites/aceitar', { codigo, senha });

  const conta = (endereco = BIA.email): User => {
    const achada = banco.linhas(User).find((u) => u.email === endereco);
    if (!achada) throw new Error(`Sem conta com o e-mail ${endereco}`);
    return achada;
  };
  /** O código do último link enviado, como quem abre o e-mail. */
  const codigoRecebido = (): string => {
    const [, link] = email.sendConvite.mock.lastCall as [string, string, string];
    return new URLSearchParams(new URL(link).hash.slice(1)).get('codigo') ?? '';
  };
  const terminarOsEnvios = () => new Promise((resolve) => setImmediate(resolve));

  const cadastrar = async (dados: object = {}): Promise<{ id: string; codigo: string }> => {
    const { body } = await pedir('post', '/users', { ...BIA, ...dados }).expect(201);
    return { id: body.data.id as string, codigo: codigoRecebido() };
  };

  describe('cadastro', () => {
    it('should save the person without a password and send the link to them', async () => {
      const antes = Date.now();
      const { body } = await pedir('post', '/users', BIA).expect(201);

      const [destinatario, link, nome] = email.sendConvite.mock.lastCall as [string, string, string];
      expect([destinatario, nome]).toEqual([BIA.email, BIA.name]);
      expect(link).toMatch(/^https:\/\/ged\.exemplo\.com\/convite#codigo=[0-9a-f]{64}$/);
      expect(body.data).toMatchObject({ convite: { enviado: true, vencido: false }, ultimoAcessoEm: null });
      const dias = (new Date(body.data.convite.expiraEm).getTime() - antes) / DIA_MS;
      expect(dias).toBeCloseTo(7, 2);
      expect(conta().passwordHash).toBeNull();
    });

    it('should keep only the digest of the code, and let it out nowhere but the e-mail', async () => {
      const { body: criada } = await pedir('post', '/users', BIA).expect(201);
      const codigo = codigoRecebido();
      const { body: lista } = await pedir('get', '/users').expect(200);
      await verificar(codigo).expect(200);
      await aceitar(codigo, 'fraca').expect(400);
      const { body: aceita } = await aceitar(codigo);
      await aceitar(codigo).expect(400);

      const resumo = createHash('sha256').update(codigo).digest('hex');
      expect(conta().conviteCodigoHash).toBe(resumo);
      const saidas = JSON.stringify([criada, lista, aceita, auditoria.mock.calls, logDeErros.mock.calls]);
      expect(saidas).not.toContain(codigo);
      expect(saidas).not.toContain(resumo);
      expect(JSON.stringify(banco.linhas(User))).not.toContain(codigo);
    });

    it('should keep the person when the e-mail fails, say so, and log only the code of the failure', async () => {
      const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      email.sendConvite.mockImplementation((_para: string, link: string) =>
        Promise.reject(Object.assign(new Error(`550 recusada: ${link}`), { code: 'EMESSAGE', responseCode: 550 })),
      );

      const { body } = await pedir('post', '/users', BIA).expect(201);

      expect(body.data.convite).toMatchObject({ enviado: false, vencido: false });
      expect(conta().name).toBe(BIA.name);
      expect(JSON.stringify(erro.mock.calls)).toContain('EMESSAGE 550');
      expect(JSON.stringify(erro.mock.calls)).not.toContain(codigoRecebido());
      erro.mockRestore();
    });

    it('should send nothing when the registration is refused', async () => {
      await cadastrar();
      email.sendConvite.mockClear();

      await pedir('post', '/users', BIA).expect(409);

      expect(email.sendConvite).not.toHaveBeenCalled();
    });
  });

  describe('ninguém define a senha de outra pessoa', () => {
    it.each([
      ['password', { password: SENHA }],
      ['senha', { senha: SENHA }],
      ['the stored hash', { passwordHash: 'x' }],
      ['the pending mark', { convitePendente: false }],
    ])('should refuse %s in the registration and in the edition', async (_caso, campo) => {
      await pedir('post', '/users', { ...BIA, ...campo }).expect(400);
      expect(banco.linhas(User)).toHaveLength(1);

      const { id } = await cadastrar();
      await pedir('patch', `/users/${id}`, { name: 'Bia', ...campo }).expect(400);
      await pedir('patch', `/users/${id}/status`, { isActive: true, ...campo }).expect(400);
      await pedir('post', `/users/${id}/convite`, campo).expect(200);

      expect(conta()).toMatchObject({ passwordHash: null, convitePendente: true, name: BIA.name });
    });
  });

  describe('Convite pendente', () => {
    const SESSAO = '00000000-0000-4000-8000-00000000000a';
    const tokensDe = ({ id, email: endereco }: User) => {
      const jwt = app.get(JwtService);
      return {
        acesso: jwt.sign({ sub: id, email: endereco, role: 'VIEWER', sid: SESSAO }),
        renovacao: jwt.sign({ sub: id, sid: SESSAO, rememberMe: true }, { secret: 'y'.repeat(32), expiresIn: 900 }),
      };
    };

    it('should not log in, whatever the password, with the same answer of someone who does not exist', async () => {
      await cadastrar();

      const { body: pendente } = await entrar(BIA.email, SENHA).expect(401);
      const { body: ninguem } = await entrar('ninguem@ged.local', SENHA).expect(401);

      expect(pendente.error).toEqual(ninguem.error);
    });

    it('should not use nor renew a session, even with well signed tokens', async () => {
      await cadastrar();
      const { acesso, renovacao } = tokensDe(conta());
      banco.inserir(RefreshToken, {
        userId: conta().id, sessaoId: SESSAO, token: createHash('sha256').update(renovacao).digest('hex'), expiresAt: new Date(Date.now() + DIA_MS),
      });

      await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${acesso}`).expect(401);
      await semSessao('/auth/refresh', { refreshToken: renovacao }).expect(401);
    });

    it('should answer the recovery the same way to everyone, and write only to who has a password', async () => {
      await cadastrar();
      const recuperar = (endereco: string) => semSessao('/auth/forgot-password', { email: endereco }).expect(200);

      const respostas = [await recuperar(BIA.email), await recuperar('ninguem@ged.local'), await recuperar(ada.email)];
      await terminarOsEnvios();

      expect(new Set(respostas.map(({ body }) => body.data.message)).size).toBe(1);
      expect(email.sendPasswordReset.mock.calls.map(([para]) => para)).toEqual([ada.email]);
      expect(banco.linhas(PasswordResetToken).map(({ userId }) => userId)).toEqual([ada.id]);
    });

    it('should answer the recovery without waiting for the e-mail, nor telling that it failed', async () => {
      const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      email.sendPasswordReset.mockReturnValueOnce(new Promise(() => undefined));
      await semSessao('/auth/forgot-password', { email: ada.email }).expect(200);

      email.sendPasswordReset.mockRejectedValueOnce(new Error('servidor fora'));
      await semSessao('/auth/forgot-password', { email: ada.email }).expect(200);
      await terminarOsEnvios();
      erro.mockRestore();
    });

    it('should not take a password from a recovery link', async () => {
      await cadastrar();
      const token = 'a'.repeat(64);
      banco.inserir(PasswordResetToken, {
        userId: conta().id, tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + DIA_MS),
      });

      await semSessao('/auth/reset-password', { token, newPassword: SENHA }).expect(400);

      expect(conta()).toMatchObject({ passwordHash: null, convitePendente: true });
    });
  });

  describe('departamento inativo', () => {
    const comoSystem = () =>
      banco.inserir(User, { name: 'Systa', email: 'systa@ged.local', role: 'SUPER_ADMIN', isActive: true, perfilEmpresaId: null });

    it.each([
      ['quem cuida dos usuários', () => ada],
      ['o Super Admin', comoSystem],
    ])('should give no perfil in it, by Convite or by edition, to %s', async (_quem, autor) => {
      const consulta = perfil('Consulta', 'DEPARTAMENTO', [], PERFIL_PRONTO.CONSULTA);
      const departamentos = [{ departamentoId: fin.id, perfilId: consulta.id }];
      const { id } = await cadastrar();
      email.sendConvite.mockClear();
      banco.linhas(Department)[0]!.isActive = false;
      const antes = [banco.linhas(User).length, banco.linhas(UserDepartment).length];
      const quem = autor();

      const corpo = { ...BIA, email: 'caio@ged.local', departamentos };
      const convite = await pedir('post', '/users', corpo, quem).expect(400);
      const edicao = await pedir('patch', `/users/${id}`, { departamentos }, quem).expect(400);

      for (const { body } of [convite, edicao]) {
        expect(body.error.message).toBe('O departamento Financeiro está inativo e não recebe perfis novos');
      }
      expect(banco.linhas(UserDepartment)).toHaveLength(antes[1]!);
      expect(banco.linhas(User).filter((u) => u.email === 'caio@ged.local')).toHaveLength(0);
      expect(email.sendConvite).not.toHaveBeenCalled();
    });
  });

  describe('aceitar', () => {
    it('should create the password and open the account, with the perfis given in the registration', async () => {
      const consulta = perfil('Consulta', 'DEPARTAMENTO', ['VISUALIZAR']);
      const { codigo } = await cadastrar();
      banco.inserir(UserDepartment, { usuarioId: conta().id, departamentoId: fin.id, perfilId: consulta.id });

      expect((await verificar(codigo).expect(200)).body.data).toEqual({ situacao: 'VALIDO' });
      await aceitar(codigo).expect(204);
      const { body } = await entrar(BIA.email, SENHA).expect(200);

      const eu = await request(app.getHttpServer())
        .get('/auth/me').set('Authorization', `Bearer ${body.data.accessToken}`).expect(200);
      expect(eu.body.data.departamentos).toMatchObject([{ nome: 'Financeiro', perfil: { nome: 'Consulta' } }]);
      expect(auditoria.mock.calls.map(([{ acao, usuarioId }]) => [acao, usuarioId])).toEqual([
        ['CRIAR_USUARIO', ada.id], ['ACEITAR_CONVITE', conta().id], ['LOGIN', conta().id],
      ]);
      const { body: lista } = await pedir('get', `/users/${conta().id}`).expect(200);
      expect(lista.data.convite).toBeNull();
    });

    it('should work only once', async () => {
      const { codigo } = await cadastrar();
      await aceitar(codigo).expect(204);

      const { body } = await aceitar(codigo, 'Outra-Senha-2').expect(400);

      expect(body.error).toMatchObject({ details: { situacao: 'USADO' }, message: expect.stringContaining('já foi usado') });
      expect((await verificar(codigo)).body.data).toEqual({ situacao: 'USADO' });
      await entrar(BIA.email, 'Outra-Senha-2').expect(401);
      await entrar(BIA.email, SENHA).expect(200);
    });

    it('should refuse an expired link', async () => {
      const { codigo } = await cadastrar();
      conta().conviteExpiraEm = new Date(Date.now() - 1000);

      expect((await verificar(codigo)).body.data).toEqual({ situacao: 'VENCIDO' });
      const { body } = await aceitar(codigo).expect(400);

      expect(body.error).toMatchObject({ details: { situacao: 'VENCIDO' }, message: expect.stringContaining('Peça outro') });
      expect(conta().passwordHash).toBeNull();
      const { body: lista } = await pedir('get', `/users/${conta().id}`).expect(200);
      expect(lista.data.convite.vencido).toBe(true);
    });

    it.each([['unknown', 'f'.repeat(64)], ['broken', 'abc'], ['empty', '']])(
      'should refuse an %s code, without saying anything else', async (_caso, codigo) => {
        await cadastrar();

        expect((await verificar(codigo)).body.data).toEqual({ situacao: 'INVALIDO' });
        const { body } = await aceitar(codigo).expect(400);

        expect(body.error.details).toEqual({ situacao: 'INVALIDO' });
        expect(JSON.stringify(body)).not.toMatch(/bia/i);
      },
    );

    it('should not let an inactive person in by the link, nor say that they are inactive', async () => {
      const { id, codigo } = await cadastrar();
      await pedir('patch', `/users/${id}/status`, { isActive: false }).expect(200);

      expect((await verificar(codigo)).body.data).toEqual({ situacao: 'INVALIDO' });
      const { body } = await aceitar(codigo).expect(400);

      expect(body.error.details).toEqual({ situacao: 'INVALIDO' });
      expect(conta().passwordHash).toBeNull();
    });

    it.each(['curta1A', 'semmaiuscula1', 'SEMMINUSCULA1', 'SemNumero'])('should refuse the weak password %s', async (senha) => {
      const { codigo } = await cadastrar();

      const { body } = await aceitar(codigo, senha).expect(400);

      expect(body.error.message).toEqual([expect.stringMatching(/^A senha deve/)]);
      expect(conta().convitePendente).toBe(true);
    });
  });

  describe('reenviar', () => {
    const reenviar = (id: string, autor = ada) => pedir('post', `/users/${id}/convite`, undefined, autor);

    it('should send a new link, valid for 7 days more, and end the previous one', async () => {
      const { id, codigo: anterior } = await cadastrar();
      conta().conviteExpiraEm = new Date(Date.now() - 1000);

      const { body } = await reenviar(id).expect(200);
      const novo = codigoRecebido();

      expect(body.data.convite).toMatchObject({ enviado: true, vencido: false });
      expect(novo).not.toBe(anterior);
      expect((await aceitar(anterior).expect(400)).body.error.details).toEqual({ situacao: 'INVALIDO' });
      await aceitar(novo).expect(204);
      expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ acao: 'REENVIAR_CONVITE', usuarioId: ada.id, entidadeId: id }));
    });

    it('should say when the new link was not sent', async () => {
      const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { id } = await cadastrar();
      email.sendConvite.mockRejectedValueOnce(new Error('fora'));

      const { body } = await reenviar(id).expect(200);

      expect(body.data.convite.enviado).toBe(false);
      erro.mockRestore();
    });

    it('should refuse who already has a password, and who is inactive', async () => {
      const { id, codigo } = await cadastrar();
      await pedir('patch', `/users/${id}/status`, { isActive: false }).expect(200);
      expect((await reenviar(id).expect(409)).body.error.message).toBe('Ative o usuário antes de reenviar o Convite');

      await pedir('patch', `/users/${id}/status`, { isActive: true }).expect(200);
      await aceitar(codigo).expect(204);
      email.sendConvite.mockClear();
      expect((await reenviar(id).expect(409)).body.error.message).toBe('Esta pessoa já aceitou o Convite');
      expect(email.sendConvite).not.toHaveBeenCalled();
      await entrar(BIA.email, SENHA).expect(200);
    });

    it('should require every permission of the perfis of the person', async () => {
      const { id, codigo } = await cadastrar();
      const deSigilosos = perfil('Sigilosos', 'DEPARTAMENTO', ['ACESSAR_SIGILOSOS']);
      banco.inserir(UserDepartment, { usuarioId: id, departamentoId: fin.id, perfilId: deSigilosos.id });

      const { body } = await reenviar(id).expect(403);

      expect(body.error.message).toContain('"Acessar sigilosos"');
      expect((await verificar(codigo)).body.data).toEqual({ situacao: 'VALIDO' });
    });

    it('should not exist for a Super Admin seen by someone else', async () => {
      const systa = banco.inserir(User, { name: 'Systa', email: 'systa@ged.local', role: 'SUPER_ADMIN', isActive: true, perfilEmpresaId: null });

      await reenviar(systa.id).expect(404);
      await reenviar('b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11').expect(404);
    });
  });

  describe('último acesso', () => {
    it('should be the last login, shown in the list, and not the renewal of the session', async () => {
      const { body } = await entrar(ada.email, SENHA).expect(200);
      const { body: lista } = await pedir('get', '/users').expect(200);
      const [{ ultimoAcessoEm }] = lista.data as [{ ultimoAcessoEm: string }];
      expect(Date.now() - new Date(ultimoAcessoEm).getTime()).toBeLessThan(10_000);

      const ontem = new Date(Date.now() - DIA_MS);
      conta(ada.email).ultimoAcessoEm = ontem;
      await semSessao('/auth/refresh', { refreshToken: body.data.refreshToken }).expect(200);
      expect(conta(ada.email).ultimoAcessoEm).toEqual(ontem);
    });

    it('should not change with a refused login', async () => {
      await entrar(ada.email, 'Senha-Errada-1').expect(401);

      expect(conta(ada.email).ultimoAcessoEm).toBeNull();
    });
  });

  it('should mark the 401 given before the route, which the web may repeat', async () => {
    const { body } = await request(app.getHttpServer()).get('/users').set('Authorization', 'Bearer vencido').expect(401);
    expect(body.error).toMatchObject({
      message: 'Sua sessão expirou. Entre novamente para continuar.', details: { recusa: 'TOKEN_DE_ACESSO' },
    });

    const login = await entrar(ada.email, 'Senha-Errada-1').expect(401);
    expect(login.body.error.details).toBeUndefined();
  });
});
