import { RequestMethod, ValidationPipe, type INestApplication, type Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Perfil, User } from '@ged/database';
import { PERFIL_PRONTO, PERMISSOES_DA_EMPRESA, type PermissaoDaEmpresa } from '@ged/types';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { PortalAppearanceController } from '@/modules/appearance/portal-appearance.controller';
import { PortalAppearanceService } from '@/modules/appearance/portal-appearance.service';
import { SystemAppearanceController } from '@/modules/appearance/system-appearance.controller';
import { SystemAppearanceService } from '@/modules/appearance/system-appearance.service';
import { AuditLogsController } from '@/modules/audit-logs/audit-logs.controller';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { PessoasNaAuditoria } from '@/modules/audit-logs/pessoas-na-auditoria';
import { SigilososNaAuditoria } from '@/modules/audit-logs/sigilosos-na-auditoria';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { ClassesController } from '@/modules/classes/classes.controller';
import { ClassesService } from '@/modules/classes/classes.service';
import { TemporalidadesService } from '@/modules/classes/temporalidades.service';
import { ConfiguracaoDaAvaliacaoController } from '@/modules/company/avaliacao/configuracao-da-avaliacao.controller';
import { ConfiguracaoDaAvaliacaoService } from '@/modules/company/avaliacao/configuracao-da-avaliacao.service';
import { CompanyAddressesController } from '@/modules/company/addresses/company-addresses.controller';
import { CompanyAddressesService } from '@/modules/company/addresses/company-addresses.service';
import { CompanyCnaesController } from '@/modules/company/cnaes/company-cnaes.controller';
import { CompanyCnaesService } from '@/modules/company/cnaes/company-cnaes.service';
import { CompanyController } from '@/modules/company/company.controller';
import { CompanyService } from '@/modules/company/company.service';
import { CompanyEmailsController } from '@/modules/company/emails/company-emails.controller';
import { CompanyEmailsService } from '@/modules/company/emails/company-emails.service';
import { CompanyPhonesController } from '@/modules/company/phones/company-phones.controller';
import { CompanyPhonesService } from '@/modules/company/phones/company-phones.service';
import { DashboardController } from '@/modules/dashboard/dashboard.controller';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { DepartmentsController } from '@/modules/departments/departments.controller';
import { DepartmentsService } from '@/modules/departments/departments.service';
import { EnderecamentoController } from '@/modules/enderecamento/enderecamento.controller';
import { EnderecamentoService } from '@/modules/enderecamento/enderecamento.service';
import { ModoUsoController } from '@/modules/modo-uso/modo-uso.controller';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { PerfisController } from '@/modules/perfis/perfis.controller';
import { PerfisService } from '@/modules/perfis/perfis.service';
import { SystemSettingsController } from '@/modules/system-settings/system-settings.controller';
import { SystemSettingsService } from '@/modules/system-settings/system-settings.service';
import { TiposDocumentaisController } from '@/modules/tipos-documentais/tipos-documentais.controller';
import { TiposDocumentaisService } from '@/modules/tipos-documentais/tipos-documentais.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ConvitesService } from '@/modules/convites/convites.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersController } from '@/modules/users/users.controller';
import { UsersService } from '@/modules/users/users.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const ID = 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11';

const PESSOA = {
  name: 'Bia Lima', email: 'bia@ged.local', pessoaFisica: { nome: 'Bia', sobrenome: 'Lima' },
};
const ENDERECO = {
  tipo: 'COMERCIAL', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'São Paulo', estado: 'SP', cep: '01310100',
};
const TELEFONE = { tipo: 'COMERCIAL', numero: '1133334444' };
const EMAIL = { tipo: 'PRINCIPAL', endereco: 'contato@empresa.com' };
const CNAE = { codigo: '6201501', descricao: 'Desenvolvimento de programas' };
const CORES = {
  primaryColor: '#112233', secondaryColor: '#445566', backgroundColor: '#ffffff', useDefaultTheme: false,
};
const TEXTOS = { heroTitle: 'Portal', heroSubtitle: 'Consulta', footerMessage: 'Empresa' };
const TEMPORALIDADE = {
  prazoCorrente: 1, prazoIntermediario: 1, unidade: 'ANOS', eventoInicio: 'DATA_DOCUMENTO', destinacao: 'GUARDA_PERMANENTE',
};

type Rota = readonly [metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', caminho: string, corpo?: object];

/** A matriz da spec #79, rota por rota. Várias permissões na chave: qualquer uma abre. */
const EXIGE: readonly (readonly [readonly PermissaoDaEmpresa[], readonly Rota[]])[] = [
  [['GERENCIAR_USUARIOS_PERFIS'], [
    ['GET', '/users'],
    ['POST', '/users', PESSOA],
    ['POST', '/users/:id/convite'],
    ['GET', '/users/:id'],
    ['PATCH', '/users/:id', { name: 'Bia Souza' }],
    ['PATCH', '/users/:id/status', { isActive: false }],
    ['DELETE', '/users/:id'],
    ['GET', '/perfis'],
    ['GET', '/perfis/concessao'],
    ['GET', '/perfis/edicao'],
    ['POST', '/perfis', { nome: 'Estágio', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR'] }],
    ['PATCH', '/perfis/:id', { nome: 'Estagiários' }],
    ['DELETE', '/perfis/:id'],
  ]],
  [['GERENCIAR_DEPARTAMENTOS'], [
    ['GET', '/departments/:id'],
    ['POST', '/departments', { nome: 'Financeiro', sigla: 'FIN' }],
    ['PATCH', '/departments/:id', { nome: 'Finanças' }],
    ['DELETE', '/departments/:id'],
    ['GET', '/departments/responsaveis'],
  ]],
  // A lista também alimenta os cadastros de pessoas e de Classes.
  [['GERENCIAR_DEPARTAMENTOS', 'GERENCIAR_USUARIOS_PERFIS', 'GERENCIAR_CLASSIFICACAO', 'ACESSAR_TODOS_DEPARTAMENTOS'], [
    ['GET', '/departments'],
  ]],
  [['EDITAR_CONFIGURACOES'], [
    ['GET', '/company'],
    ['PUT', '/company', { cnpj: '11222333000181', razaoSocial: 'Empresa S.A.' }],
    ['GET', '/company/avaliacao'],
    ['PUT', '/company/avaliacao', {
      comissao: [{ nome: 'Ana Lima', cargo: 'Arquivista' }], editalObrigatorio: true, editalPrazoDias: 30,
    }],
    ...(['addresses', 'phones', 'emails', 'cnaes'] as const).flatMap((lista): Rota[] => {
      const corpo = { addresses: ENDERECO, phones: TELEFONE, emails: EMAIL, cnaes: CNAE }[lista];
      return [
        ['GET', `/company/${lista}`],
        ['POST', `/company/${lista}`, corpo],
        ['PUT', `/company/${lista}/:id`, corpo],
        ['DELETE', `/company/${lista}/:id`],
      ];
    }),
    ['GET', '/admin/appearance/system'],
    ['PUT', '/admin/appearance/system', CORES],
    ['DELETE', '/admin/appearance/system/logo'],
    ['GET', '/admin/appearance/portal'],
    ['PUT', '/admin/appearance/portal', { ...CORES, ...TEXTOS }],
    ['DELETE', '/admin/appearance/portal/logo'],
  ]],
  [['TROCAR_MODO_USO'], [['PATCH', '/modo-uso', { modoUso: 'GED' }]]],
  [['GERENCIAR_CLASSIFICACAO'], [
    ['POST', '/classes', { codigo: '010', nome: 'Administração' }],
    ['PATCH', '/classes/:id', { nome: 'Administração geral' }],
    ['DELETE', '/classes/:id'],
    ['POST', '/classes/:id/temporalidades', TEMPORALIDADE],
  ]],
  [['GERENCIAR_ENDERECAMENTO_TIPOS'], [
    ['POST', '/enderecamentos', { nivel: 'PREDIO', nome: 'Sede' }],
    ['PATCH', '/enderecamentos/:id', { nome: 'Matriz' }],
    ['DELETE', '/enderecamentos/:id'],
    ['POST', '/tipos-documentais', { nome: 'Contrato' }],
    ['PATCH', '/tipos-documentais/:id', { nome: 'Contratos' }],
    ['DELETE', '/tipos-documentais/:id'],
  ]],
  [['CONSULTAR_AUDITORIA'], [['GET', '/audit-logs']]],
];

/** A única configuração que há por aqui é dos logs técnicos. */
const SO_DO_SUPER_ADMIN: readonly Rota[] = [
  ['GET', '/system-settings/:key'],
  ['PUT', '/system-settings/:key', { value: 'ti@ged.local' }],
];

/** Para preencher formulários e saber o modo, basta estar logado. */
const ABERTAS: readonly Rota[] = [
  ['GET', '/classes'],
  ['GET', '/classes/temporalidades-vigentes'],
  // A seleção de departamento: cada um recebe só os departamentos que alcança.
  ['GET', '/dashboard/pendencias'],
  ['GET', '/classes/:id'],
  ['GET', '/classes/:id/temporalidades'],
  ['GET', '/enderecamentos'],
  ['GET', '/tipos-documentais'],
  ['GET', '/modo-uso'],
];

// Não depende da empresa, mas do departamento pedido: `departamento-exigido.integration.spec.ts`.
const NO_DEPARTAMENTO: readonly Rota[] = [['GET', '/dashboard/summary']];

// Enviam um ficheiro: a recusa é conferida como nas outras; o aceite, em logos-aparencia.
const COM_FICHEIRO: readonly Rota[] = [
  ['POST', '/admin/appearance/system/logo'],
  ['POST', '/admin/appearance/portal/logo'],
];

const CASOS = EXIGE.flatMap(([permissoes, rotas]) => rotas.map((rota) => [permissoes, rota] as const));

const ITEM = {
  id: ID, nome: 'Item', name: 'Item', isActive: true, perfilEmpresa: null, perfil: { id: ID, nome: 'Perfil' }, permissoes: [],
  mudancas: [],
  departamentoIds: [], createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'),
};
const LISTAS = ['findAll', 'findVigentes', 'findHistorico'];
const VAZIOS = new Map<string, unknown>([
  ['findByUserId', []], ['findByUserIds', new Map()], ['pessoas', new Map()], ['alterar', { antes: ITEM, depois: ITEM }],
  ['renovarConvite', { user: ITEM, codigo: '' }], ['ocultos', () => false],
]);

/** Um serviço que aceita tudo: aqui só importa quem chega até ele. */
const queAceitaTudo = (servico: Type): object => {
  const metodos = Object.getOwnPropertyNames(servico.prototype).filter((nome) => nome !== 'constructor');
  return Object.fromEntries(
    metodos.map((nome) => [
      nome,
      () => Promise.resolve(VAZIOS.get(nome) ?? (LISTAS.includes(nome) ? [ITEM] : ITEM)),
    ]),
  );
};

const CONTROLLERS: Type[] = [
  UsersController, PerfisController, DepartmentsController, CompanyController, CompanyAddressesController,
  CompanyPhonesController, CompanyEmailsController, CompanyCnaesController, ConfiguracaoDaAvaliacaoController, SystemSettingsController,
  SystemAppearanceController, PortalAppearanceController, ModoUsoController, ClassesController,
  EnderecamentoController, TiposDocumentaisController, DashboardController, AuditLogsController,
];
const SERVICOS: Type[] = [
  UsersService, CreateUserWithProfileUseCase, UserDepartmentsService, PerfisService,
  DepartmentsService, CompanyService, CompanyAddressesService, CompanyPhonesService, CompanyEmailsService,
  CompanyCnaesService, ConfiguracaoDaAvaliacaoService, SystemSettingsService, SystemAppearanceService, PortalAppearanceService, ModoUsoService,
  ClassesService, TemporalidadesService, EnderecamentoService, TiposDocumentaisService, DashboardService,
  SigilososNaAuditoria, PessoasNaAuditoria, ConvitesService,
];

/** Todas as rotas que os controllers declaram, como "GET /users/:id". */
function rotasDeclaradas(): string[] {
  return CONTROLLERS.flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller));
    const metodos: Record<string, object> = controller.prototype;
    return Object.getOwnPropertyNames(metodos).flatMap((nome) => {
      if (nome === 'constructor') return [];
      const metodo = metodos[nome] ?? {};
      const caminho: unknown = Reflect.getMetadata(PATH_METADATA, metodo);
      if (typeof caminho !== 'string') return [];
      const verbo = RequestMethod[Number(Reflect.getMetadata(METHOD_METADATA, metodo))];
      return [`${verbo} /${[base, caminho].filter((parte) => parte !== '/').join('/')}`];
    });
  });
}

describe('Permissões da empresa em cada rota (integration)', () => {
  let app: INestApplication;
  const banco = new BancoFalso();
  let perfil: Perfil;
  let ana: User;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: CONTROLLERS,
      providers: [
        ...SERVICOS.map((servico) => ({ provide: servico, useValue: queAceitaTudo(servico) })),
        {
          provide: AuditLogsService,
          useValue: { log: () => Promise.resolve(), findAll: () => Promise.resolve({ data: [], total: 0 }) },
        },
        { provide: UpdateUserUseCase, useValue: { execute: () => Promise.resolve([]) } },
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        ContaAtualService,
        JwtStrategy,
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
    perfil = banco.inserir(Perfil, { nome: 'Da empresa', escopo: 'EMPRESA', permissoes: [] });
    ana = banco.inserir(User, {
      name: 'Ana', email: 'ana@ged.local', isActive: true, perfilEmpresaId: perfil.id,
    });
  });

  const pedir = ([metodo, caminho, corpo]: Rota, key = 'error_alert_email') => {
    const url = caminho.replace(':id', ID).replace(':key', key);
    const verbo = metodo.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    return request(app.getHttpServer())
      [verbo](url)
      .set('Authorization', `Bearer ${app.get(JwtService).sign({ sub: ana.id, email: ana.email, sid: banco.sessaoDe(ana.id) })}`)
      .send(corpo);
  };

  const aceito = async (rota: Rota) => {
    const { status, body } = await pedir(rota);
    expect({ aceito: status >= 200 && status < 300, erro: body.error }).toEqual({ aceito: true, erro: undefined });
  };

  it('should have every route of these controllers in the table', () => {
    const naTabela = [...CASOS.map(([, rota]) => rota), ...SO_DO_SUPER_ADMIN, ...ABERTAS, ...NO_DEPARTAMENTO, ...COM_FICHEIRO].map(
      ([metodo, caminho]) => `${metodo} ${caminho}`,
    );

    expect(rotasDeclaradas().sort()).toEqual(naTabela.sort());
  });

  it.each(CASOS)('should open to any of %j, and to nobody else: %j', async (permissoes, rota) => {
    perfil.permissoes = PERMISSOES_DA_EMPRESA.filter((codigo) => !permissoes.includes(codigo));
    await pedir(rota).expect(403);

    for (const permissao of permissoes) {
      perfil.permissoes = [permissao];
      await aceito(rota);
    }
  });

  it.each([
    ['a prazo of zero', { editalPrazoDias: 0 }],
    ['a prazo over a year', { editalPrazoDias: 366 }],
    ['half a day', { editalPrazoDias: 1.5 }],
    ['a member without a name', { comissao: [{ nome: '  ', cargo: 'Arquivista' }] }],
    ['a member without a cargo', { comissao: [{ nome: 'Ana Lima' }] }],
  ])('should refuse in the settings of the Avaliação %s', async (_caso, errado) => {
    perfil.permissoes = ['EDITAR_CONFIGURACOES'];
    const corpo = { comissao: [], editalObrigatorio: true, editalPrazoDias: 30, ...errado };
    await pedir(['PUT', '/company/avaliacao', corpo]).expect(400);
  });

  it.each(SO_DO_SUPER_ADMIN.map((rota) => [rota]))('should open the known setting to the Super Admin only, and no other: %j', async (rota) => {
    perfil.permissoes = [...PERMISSOES_DA_EMPRESA];
    await pedir(rota).expect(403);

    ana.superAdmin = true;
    await aceito(rota);
    await pedir(rota, 'outra').expect(404);
  });

  it.each(COM_FICHEIRO.map((rota) => [rota]))('should refuse a Logo from who does not edit the Aparência: %j', async (rota) => {
    perfil.permissoes = PERMISSOES_DA_EMPRESA.filter((codigo) => codigo !== 'EDITAR_CONFIGURACOES');
    await pedir(rota).expect(403);

    perfil.permissoes = ['EDITAR_CONFIGURACOES'];
    await pedir(rota).expect(400);
  });

  it.each(ABERTAS.map((rota) => [rota]))('should open to anyone logged in: %j', async (rota) => {
    ana.perfilEmpresaId = null;

    await aceito(rota);
  });

  it.each(CASOS)('should follow the permission, and not the perfil Administrador: %j %j', async (permissoes, rota) => {
    const administrador = banco.inserir(Perfil, {
      id: PERFIL_PRONTO.ADMINISTRADOR, nome: 'Administrador', escopo: 'EMPRESA',
      permissoes: PERMISSOES_DA_EMPRESA.filter((codigo) => !permissoes.includes(codigo)),
    });
    ana.perfilEmpresaId = administrador.id;

    await pedir(rota).expect(403);
  });

  it.each(CASOS)('should open to the Super Admin, who has no perfil: %j %j', async (_permissoes, rota) => {
    ana.superAdmin = true;
    ana.perfilEmpresaId = null;

    await aceito(rota);
  });
});
