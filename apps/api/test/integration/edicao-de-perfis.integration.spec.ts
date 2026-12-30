import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Company, Department, Perfil, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, type CodigoPermissao, type Escopo, type ModoUso, type PerfilDto } from '@ged/types';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { EditarPerfisService } from '@/modules/perfis/edicao/editar-perfis.service';
import { PerfisController } from '@/modules/perfis/perfis.controller';
import { PerfisRepository } from '@/modules/perfis/perfis.repository';
import { PERFIL_REPOSITORY, PerfisService } from '@/modules/perfis/perfis.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const NINGUEM = 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11';

const ADMINISTRADOR: CodigoPermissao[] = [
  'GERENCIAR_USUARIOS_PERFIS', 'GERENCIAR_DEPARTAMENTOS', 'EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO',
  'GERENCIAR_CLASSIFICACAO', 'GERENCIAR_ENDERECAMENTO_TIPOS', 'ACESSAR_TODOS_DEPARTAMENTOS', 'CONSULTAR_AUDITORIA',
];
const GESTOR: CodigoPermissao[] = [
  'VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'GERENCIAR_ARQUIVOS',
  'EXCLUIR', 'GERENCIAR_LIXEIRA', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO',
];

// Só os dados são simulados: quem pode criar, alterar e remover perfis é a decisão de produção.
describe('Criar, alterar e remover perfis (integration)', () => {
  let app: INestApplication;
  const banco = new BancoFalso();
  const auditoria = jest.fn();

  let fin: Department;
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
      name, email: `${name.toLowerCase()}@ged.local`, role: 'VIEWER', isActive: true, perfilEmpresaId: null, ...dados,
    });

  const vincular = (usuario: User, departamento: Department, dado: Perfil) =>
    banco.inserir(UserDepartment, { usuarioId: usuario.id, departamentoId: departamento.id, perfilId: dado.id });

  const emModo = (modoUso: ModoUso) => banco.inserir(Company, { modoUso });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [PerfisController],
      providers: [
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        { provide: getRepositoryToken(Perfil), useValue: banco.repositorio(Perfil) },
        { provide: PERFIL_REPOSITORY, useClass: PerfisRepository },
        { provide: AuditLogsService, useValue: { log: auditoria } },
        PerfisService, EditarPerfisService, DarPerfisService, MudancaDeContasService, ContaAtualService, JwtStrategy,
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
    administrador = perfil('Administrador', 'EMPRESA', [...ADMINISTRADOR], PERFIL_PRONTO.ADMINISTRADOR);
    auditor = perfil('Auditor', 'EMPRESA', ['CONSULTAR_AUDITORIA'], PERFIL_PRONTO.AUDITOR);
    gestor = perfil('Gestor documental', 'DEPARTAMENTO', [...GESTOR], PERFIL_PRONTO.GESTOR_DOCUMENTAL);
    consulta = perfil('Consulta', 'DEPARTAMENTO', ['VISUALIZAR', 'BAIXAR'], PERFIL_PRONTO.CONSULTA);
    comSigilosos = perfil('Consulta de sigilosos', 'DEPARTAMENTO', ['VISUALIZAR', 'ACESSAR_SIGILOSOS']);
    systa = pessoa('Systa', { role: 'SUPER_ADMIN' });
    ada = pessoa('Ada', { role: 'ADMIN', perfilEmpresaId: administrador.id });
    ana = pessoa('Ana');
  });

  const pedir = (autor: User, metodo: 'get' | 'post' | 'patch' | 'delete', caminho: string, corpo?: object) =>
    request(app.getHttpServer())
      [metodo](caminho)
      .set('Authorization', `Bearer ${app.get(JwtService).sign({ sub: autor.id, email: autor.email, role: 'ADMIN', sid: banco.sessaoDe(autor.id) })}`)
      .send(corpo);

  const criar = (autor: User, corpo: object) => pedir(autor, 'post', '/perfis', corpo);
  const alterar = (autor: User, { id }: Perfil, corpo: object) => pedir(autor, 'patch', `/perfis/${id}`, corpo);
  const remover = (autor: User, { id }: Perfil) => pedir(autor, 'delete', `/perfis/${id}`);
  const guardado = ({ id }: { readonly id: string }) => banco.linhas(Perfil).find((p) => p.id === id);
  const mensagem = ({ body }: request.Response): string => body.error.message;

  /** Bia gerencia usuários e perfis por um perfil da empresa que não é o Administrador. */
  const bia = (outras: CodigoPermissao[] = []) =>
    pessoa('Bia', { perfilEmpresaId: perfil('RH', 'EMPRESA', ['GERENCIAR_USUARIOS_PERFIS', ...outras]).id });

  const ESTAGIO = { nome: 'Estágio', escopo: 'DEPARTAMENTO', descricao: 'Só protocola.', permissoes: ['VISUALIZAR', 'PROTOCOLAR'] };

  describe('criar', () => {
    it('should create a perfil do departamento and one da empresa', async () => {
      const { body } = await criar(ada, ESTAGIO).expect(201);
      expect(body.data).toEqual({ id: expect.any(String), ...ESTAGIO, pessoas: 0 });

      const daEmpresa = await criar(ada, { nome: 'Cadastros', escopo: 'EMPRESA', permissoes: ['GERENCIAR_DEPARTAMENTOS'] }).expect(201);
      expect(daEmpresa.body.data).toMatchObject({ escopo: 'EMPRESA', descricao: null, permissoes: ['GERENCIAR_DEPARTAMENTOS'] });

      const lista = await pedir(ada, 'get', '/perfis').expect(200);
      expect(lista.body.data.map((p: PerfilDto) => p.nome)).toEqual(expect.arrayContaining(['Estágio', 'Cadastros']));
    });

    it('should always mark Visualizar in a perfil do departamento, and keep the order of the matrix', async () => {
      const { body } = await criar(ada, { ...ESTAGIO, permissoes: ['PROTOCOLAR', 'BAIXAR', 'PROTOCOLAR'] }).expect(201);

      expect(body.data.permissoes).toEqual(['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR']);
    });

    it.each([
      ['no name', { nome: '   ' }],
      ['a name that is too long', { nome: 'x'.repeat(101) }],
      ['an unknown escopo', { escopo: 'SETOR' }],
      ['an unknown permission', { permissoes: ['VISUALIZAR', 'VOAR'] }],
      ['a permission of the other escopo', { permissoes: ['VISUALIZAR', 'GERENCIAR_USUARIOS_PERFIS'] }],
      ['no list of permissions', { permissoes: null }],
      ['a chosen id', { id: NINGUEM }],
    ])('should refuse %s', async (_caso, dados) => {
      await criar(systa, { ...ESTAGIO, ...dados }).expect(400);

      expect(banco.linhas(Perfil)).toHaveLength(5);
    });

    it('should refuse a name already used in the same escopo, whatever the case, and allow it in the other', async () => {
      const recusa = await criar(ada, { ...ESTAGIO, nome: ' CONSULTA ' }).expect(409);
      expect(mensagem(recusa)).toBe('Já existe um perfil do departamento com o nome "Consulta".');

      await criar(ada, { nome: 'Consulta', escopo: 'EMPRESA', permissoes: [] }).expect(201);
    });
  });

  describe('alterar', () => {
    it('should rename, describe, mark and unmark, keeping what was not sent', async () => {
      const { body } = await alterar(ada, consulta, { nome: ' Leitura ', permissoes: ['VISUALIZAR', 'PROTOCOLAR'] }).expect(200);
      expect(body.data).toMatchObject({ id: consulta.id, nome: 'Leitura', permissoes: ['VISUALIZAR', 'PROTOCOLAR'] });

      await alterar(ada, consulta, { descricao: 'Vê e protocola.' }).expect(200);
      expect(guardado(consulta)).toMatchObject({
        nome: 'Leitura', descricao: 'Vê e protocola.', permissoes: ['VISUALIZAR', 'PROTOCOLAR'],
      });
      await alterar(ada, consulta, { descricao: '' }).expect(200);
      expect(guardado(consulta)?.descricao).toBeNull();
    });

    it('should keep Visualizar marked in a perfil do departamento', async () => {
      const { body } = await alterar(ada, consulta, { permissoes: [] }).expect(200);

      expect(body.data.permissoes).toEqual(['VISUALIZAR']);
    });

    it('should take effect for who has the perfil at once', async () => {
      ana.perfilEmpresaId = auditor.id;
      await pedir(ana, 'get', '/perfis').expect(403);

      await alterar(ada, auditor, { permissoes: ['CONSULTAR_AUDITORIA', 'GERENCIAR_USUARIOS_PERFIS'] }).expect(200);

      await pedir(ana, 'get', '/perfis').expect(200);
    });

    it('should not take another name in use, but let the perfil change the case of its own', async () => {
      await alterar(ada, consulta, { nome: 'gestor documental' }).expect(409);
      await alterar(ada, consulta, { nome: 'CONSULTA' }).expect(200);
    });

    it.each([
      ['the escopo', { escopo: 'EMPRESA' }],
      ['a null name', { nome: null }],
      ['null permissions', { permissoes: null }],
      ['a permission of the other escopo', { permissoes: ['CONSULTAR_AUDITORIA'] }],
    ])('should refuse %s', async (_caso, corpo) => {
      await alterar(systa, consulta, corpo).expect(400);

      expect(guardado(consulta)).toMatchObject({ nome: 'Consulta', permissoes: ['VISUALIZAR', 'BAIXAR'] });
    });

    it('should answer 404 for a perfil that does not exist, and 400 for an id that is not a UUID', async () => {
      await pedir(ada, 'patch', `/perfis/${NINGUEM}`, { nome: 'Outro' }).expect(404);
      await pedir(ada, 'delete', `/perfis/${NINGUEM}`).expect(404);
      await pedir(ada, 'patch', '/perfis/consulta', { nome: 'Outro' }).expect(400);
      await pedir(ada, 'delete', '/perfis/consulta').expect(400);
    });
  });

  describe('remover', () => {
    it('should remove a perfil nobody has', async () => {
      await remover(ada, auditor).expect(204);

      expect(guardado(auditor)).toBeUndefined();
    });

    it('should refuse one in use and say how many people have it, each counted once', async () => {
      const rh = banco.inserir(Department, { nome: 'RH', sigla: 'RH', isActive: true });
      vincular(ana, fin, consulta);
      vincular(ana, rh, consulta);

      const uma = await remover(ada, consulta).expect(409);
      expect(mensagem(uma)).toBe('1 pessoa tem o perfil "Consulta". Dê outro perfil a ela antes de removê-lo.');

      vincular(pessoa('Caio', { isActive: false }), fin, consulta);
      const duas = await remover(ada, consulta).expect(409);
      expect(mensagem(duas)).toBe('2 pessoas têm o perfil "Consulta". Dê outro perfil a elas antes de removê-lo.');
      expect(guardado(consulta)).toBeDefined();
    });

    it('should tell in the list how many people have each perfil', async () => {
      vincular(ana, fin, consulta);
      ana.perfilEmpresaId = auditor.id;

      const { body } = await pedir(ada, 'get', '/perfis').expect(200);

      const pessoas = Object.fromEntries(body.data.map((p: PerfilDto) => [p.nome, p.pessoas]));
      expect(pessoas).toEqual({
        Administrador: 1, Auditor: 1, 'Gestor documental': 0, Consulta: 1, 'Consulta de sigilosos': 0,
      });
    });
  });

  describe('quem altera', () => {
    it('should let nobody change or remove a perfil they have', async () => {
      const rh = bia(['ACESSAR_TODOS_DEPARTAMENTOS']);
      vincular(rh, fin, consulta);
      const daEmpresa = guardado({ id: rh.perfilEmpresaId ?? '' });
      if (!daEmpresa) throw new Error('perfil ausente');

      for (const dela of [daEmpresa, consulta]) {
        const recusa = await alterar(rh, dela, { nome: 'Outro nome' }).expect(403);
        expect(mensagem(recusa)).toBe(`Ninguém altera nem remove um perfil que tem, e você tem "${dela.nome}". Peça a outra pessoa.`);
        await alterar(rh, dela, { permissoes: [] }).expect(403);
        await remover(rh, dela).expect(403);
      }
      await alterar(rh, gestor, { nome: 'Gestão' }).expect(200);
    });

    it('should let only the Super Admin change the perfil Administrador', async () => {
      const completa = pessoa('Bia', { perfilEmpresaId: perfil('Direção', 'EMPRESA', [...ADMINISTRADOR]).id });

      for (const autor of [ada, completa]) {
        const recusa = await alterar(autor, administrador, { nome: 'Chefia' }).expect(403);
        expect(mensagem(recusa)).toBe('Só o Super Admin altera ou remove o perfil "Administrador".');
      }
      ada.perfilEmpresaId = auditor.id;
      await remover(completa, administrador).expect(403);

      await alterar(systa, administrador, {
        permissoes: ADMINISTRADOR.filter((p) => p !== 'ACESSAR_TODOS_DEPARTAMENTOS'),
      }).expect(200);
      expect(guardado(administrador)?.permissoes).not.toContain('ACESSAR_TODOS_DEPARTAMENTOS');
    });

    it('should require every permission of the perfil, before and after the change', async () => {
      const rh = bia(['GERENCIAR_DEPARTAMENTOS']);
      const cadastros = perfil('Cadastros', 'EMPRESA', ['GERENCIAR_DEPARTAMENTOS']);

      const antes = await alterar(rh, auditor, { permissoes: [] }).expect(403);
      expect(mensagem(antes)).toBe('Você não pode alterar nem remover o perfil "Auditor": não tem "Consultar Auditoria".');
      await alterar(rh, auditor, { nome: 'Outro nome' }).expect(403);
      await remover(rh, auditor).expect(403);

      const depois = await alterar(rh, cadastros, { permissoes: ['CONSULTAR_AUDITORIA', 'EDITAR_CONFIGURACOES'] }).expect(403);
      expect(mensagem(depois)).toBe(
        'Só se põe em um perfil o que se tem. Você não tem "Editar empresa, configurações e Aparência", "Consultar Auditoria".',
      );
      await criar(rh, { nome: 'Novo', escopo: 'EMPRESA', permissoes: ['CONSULTAR_AUDITORIA'] }).expect(403);
      expect(guardado(cadastros)?.permissoes).toEqual(['GERENCIAR_DEPARTAMENTOS']);

      await alterar(rh, cadastros, { permissoes: ['GERENCIAR_USUARIOS_PERFIS'] }).expect(200);
      await remover(rh, cadastros).expect(204);
    });

    it('should require the permissions of a perfil do departamento in every departamento', async () => {
      const rh = bia();
      vincular(rh, fin, gestor); // tem todas as de Consulta, mas só no Financeiro, e é o único

      const recusa = await alterar(rh, consulta, { nome: 'Leitura' }).expect(403);
      expect(mensagem(recusa)).toBe(
        'Você não pode alterar nem remover o perfil "Consulta": não tem, em todos os departamentos, "Visualizar", "Baixar".',
      );
      await remover(rh, consulta).expect(403);
      await criar(rh, ESTAGIO).expect(403);
      await criar(rh, { ...ESTAGIO, permissoes: [] }).expect(403); // Visualizar entra sempre
    });

    it('should leave Acessar sigilosos to the Super Admin', async () => {
      await criar(ada, { ...ESTAGIO, permissoes: ['ACESSAR_SIGILOSOS'] }).expect(403);
      await alterar(ada, consulta, { permissoes: ['VISUALIZAR', 'ACESSAR_SIGILOSOS'] }).expect(403);
      await alterar(ada, comSigilosos, { permissoes: ['VISUALIZAR'] }).expect(403);
      await remover(ada, comSigilosos).expect(403);

      await alterar(systa, consulta, { permissoes: ['VISUALIZAR', 'ACESSAR_SIGILOSOS'] }).expect(200);
      await remover(systa, comSigilosos).expect(204);
    });

    it('should refuse who does not manage perfis', async () => {
      ana.perfilEmpresaId = auditor.id;

      await criar(ana, ESTAGIO).expect(403);
      await alterar(ana, consulta, { nome: 'Leitura' }).expect(403);
      await remover(ana, consulta).expect(403);
      await pedir(ana, 'get', '/perfis/edicao').expect(403);
    });
  });

  describe('sempre resta um Administrador ativo', () => {
    const SEM_GERENCIAR = ADMINISTRADOR.filter((p) => p !== 'GERENCIAR_USUARIOS_PERFIS');

    it('should refuse to take Gerenciar usuários e perfis off the perfil of the last ones', async () => {
      pessoa('Outra', { perfilEmpresaId: administrador.id });

      const recusa = await alterar(systa, administrador, { permissoes: SEM_GERENCIAR }).expect(409);

      expect(mensagem(recusa)).toContain('Administrador ativo');
      expect(guardado(administrador)?.permissoes).toEqual(ADMINISTRADOR);
    });

    it('should allow it while someone manages by another perfil', async () => {
      bia();

      await alterar(systa, administrador, { permissoes: SEM_GERENCIAR }).expect(200);
    });
  });

  describe('no RED', () => {
    beforeEach(() => emModo('RED'));

    it('should keep the permissions the screen does not show, whatever is sent', async () => {
      const visiveis = GESTOR.filter((p) => p !== 'TRANSFERIR_RECOLHER' && p !== 'APROVAR_EXCLUSAO' && p !== 'BAIXAR');

      const { body } = await alterar(ada, gestor, { permissoes: visiveis }).expect(200);

      expect(body.data.permissoes).toEqual(GESTOR.filter((p) => p !== 'BAIXAR'));
    });

    it('should not put on a perfil a permission nobody can see there', async () => {
      const { body } = await criar(ada, { ...ESTAGIO, permissoes: ['VISUALIZAR', 'APROVAR_EXCLUSAO'] }).expect(201);
      expect(body.data.permissoes).toEqual(['VISUALIZAR']);

      await alterar(ada, consulta, { permissoes: ['VISUALIZAR', 'APROVAR_EXCLUSAO'] }).expect(200);
      expect(guardado(consulta)?.permissoes).toEqual(['VISUALIZAR']);
    });

    it('should count the hidden permissions and name them in words that make sense there', async () => {
      const rh = bia();
      const soClassifica = perfil('Classificação', 'DEPARTAMENTO', ['CLASSIFICAR', 'APROVAR_EXCLUSAO']);

      const recusa = await alterar(rh, soClassifica, { nome: 'Outro' }).expect(403);

      expect(mensagem(recusa)).toContain('"Definir categoria", "Aprovar exclusão (só no GED)"');
    });
  });

  it('should let the hidden permissions be changed in the GED', async () => {
    emModo('GED');

    const { body } = await alterar(ada, gestor, { permissoes: ['VISUALIZAR'] }).expect(200);

    expect(body.data.permissoes).toEqual(['VISUALIZAR']);
  });

  describe('GET /perfis/edicao', () => {
    it('should say why each perfil cannot be changed, and what cannot be marked', async () => {
      const rh = bia(['ACESSAR_TODOS_DEPARTAMENTOS']);
      vincular(rh, fin, consulta);

      const { body } = await pedir(rh, 'get', '/perfis/edicao').expect(200);

      expect(body.data).toEqual({
        impedimentos: {
          [administrador.id]: 'SO_SUPER_ADMIN',
          [auditor.id]: 'FALTAM_PERMISSOES',
          [consulta.id]: 'PERFIL_PROPRIO',
          [comSigilosos.id]: 'FALTAM_PERMISSOES',
          [rh.perfilEmpresaId ?? '']: 'PERFIL_PROPRIO',
        },
        permissoesQueFaltam: [
          'ACESSAR_SIGILOSOS', 'GERENCIAR_DEPARTAMENTOS', 'EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO',
          'GERENCIAR_CLASSIFICACAO', 'GERENCIAR_ENDERECAMENTO_TIPOS', 'CONSULTAR_AUDITORIA',
        ],
      });
    });

    it('should hold nothing back from the Super Admin', async () => {
      const { body } = await pedir(systa, 'get', '/perfis/edicao').expect(200);

      expect(body.data).toEqual({ impedimentos: {}, permissoesQueFaltam: [] });
    });
  });

  describe('Auditoria', () => {
    const registros = () =>
      auditoria.mock.calls.map(([{ acao, usuarioId, entidade, entidadeId, dadosAnteriores, dadosNovos }]) => ({
        acao, usuarioId, entidade, entidadeId, dadosAnteriores, dadosNovos,
      }));

    it('should record the perfil created, changed and removed, with the values before and after', async () => {
      const { body } = await criar(ada, ESTAGIO).expect(201);
      const { id } = body.data;
      await alterar(ada, body.data, { nome: 'Estagiários', permissoes: ['VISUALIZAR'] }).expect(200);
      await remover(ada, body.data).expect(204);

      const comum = { usuarioId: ada.id, entidade: 'Perfil', entidadeId: id };
      const novo = { ...ESTAGIO, nome: 'Estagiários', permissoes: ['VISUALIZAR'] };
      expect(registros()).toEqual([
        { ...comum, acao: 'CRIAR_PERFIL', dadosAnteriores: null, dadosNovos: ESTAGIO },
        { ...comum, acao: 'ATUALIZAR_PERFIL', dadosAnteriores: ESTAGIO, dadosNovos: novo },
        { ...comum, acao: 'REMOVER_PERFIL', dadosAnteriores: novo, dadosNovos: null },
      ]);
    });

    it('should record nothing when nothing changed or the change was refused', async () => {
      await alterar(ada, consulta, { nome: 'Consulta', permissoes: ['BAIXAR', 'VISUALIZAR'] }).expect(200);
      await alterar(ada, comSigilosos, { nome: 'Outro' }).expect(403);
      await remover(ada, administrador).expect(403);

      expect(registros()).toEqual([]);
    });
  });
});
