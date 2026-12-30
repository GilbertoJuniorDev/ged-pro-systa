import { Controller, Get, UseGuards, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Department, Perfil, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, PERMISSOES_DA_EMPRESA, type CodigoPermissao, type Role } from '@ged/types';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AcessoModule } from '@/modules/acesso/acesso.module';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { AuthService } from '@/modules/auth/auth.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

// Uma rota por papel antigo, com as mesmas guardas dos controllers ainda não migrados.
@Controller('antigas')
@UseGuards(JwtAuthGuard, RolesGuard)
class RotasAntigasController {
  @Get('admin') @Roles('ADMIN') admin(): string { return 'ok'; }
  @Get('systa') @Roles('SUPER_ADMIN') systa(): string { return 'ok'; }
}

describe('Checagens antigas consultam os perfis (integration)', () => {
  let app: INestApplication;
  let banco: BancoFalso;
  let fin: Department;
  let rh: Department;
  let ana: User;

  beforeAll(async () => {
    banco = new BancoFalso();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
        {
          module: class BancoModule {},
          global: true,
          providers: [{ provide: getDataSourceToken(), useValue: banco.dataSource }],
          exports: [getDataSourceToken()],
        },
        AcessoModule,
      ],
      controllers: [RotasAntigasController, AuthController],
      providers: [
        JwtStrategy,
        RolesGuard,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: AuthService, useValue: {} },
        { provide: AuditLogsService, useValue: {} },
        { provide: ModoUsoService, useValue: { obterModoAtual: () => Promise.resolve({ modoUso: 'GED' }) } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    banco.limpar();
    fin = banco.inserir(Department, {
      nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde', isActive: true,
    });
    rh = banco.inserir(Department, { nome: 'RH', sigla: 'RH', icone: null, cor: null, isActive: true });
    ana = banco.inserir(User, {
      name: 'Ana', email: 'ana@ged.local', role: 'VIEWER', isActive: true, perfilEmpresaId: null,
    });
  });

  // O papel do token é o de quando a pessoa entrou.
  const abrir = (caminho: string, papelNoToken: Role = 'VIEWER') =>
    request(app.getHttpServer())
      .get(caminho)
      .set(
        'Authorization',
        `Bearer ${app.get(JwtService).sign({ sub: ana.id, email: ana.email, role: papelNoToken, sid: banco.sessaoDe(ana.id) })}`,
      );

  const naEmpresa = (id: string | undefined, permissoes: CodigoPermissao[]) => {
    const perfil = banco.inserir(Perfil, { ...(id && { id }), nome: 'Da empresa', escopo: 'EMPRESA', permissoes });
    ana.perfilEmpresaId = perfil.id;
    return perfil;
  };

  const noDepartamento = (departamento: Department, permissoes: CodigoPermissao[]) => {
    const perfil = banco.inserir(Perfil, { nome: 'Do departamento', escopo: 'DEPARTAMENTO', permissoes });
    banco.inserir(UserDepartment, { usuarioId: ana.id, departamentoId: departamento.id, perfilId: perfil.id });
    return perfil;
  };

  it('should make the old papel follow the perfil Administrador, at once and whatever the token says', async () => {
    const administrador = naEmpresa(PERFIL_PRONTO.ADMINISTRADOR, ['GERENCIAR_USUARIOS_PERFIS']);
    await abrir('/antigas/admin', 'VIEWER').expect(200);

    ana.perfilEmpresaId = null;
    ana.role = 'ADMIN';
    await abrir('/antigas/admin', 'ADMIN').expect(403);
    await abrir('/antigas/systa', 'SUPER_ADMIN').expect(403);

    ana.perfilEmpresaId = administrador.id;
    await abrir('/antigas/systa', 'SUPER_ADMIN').expect(403);
  });

  it('should keep Super Admin above the perfis', async () => {
    ana.role = 'SUPER_ADMIN';

    await abrir('/antigas/systa').expect(200);
  });

  it('should stop answering a person who was deactivated or removed, even with a valid token', async () => {
    ana.role = 'SUPER_ADMIN';
    ana.isActive = false;
    await abrir('/antigas/systa', 'SUPER_ADMIN').expect(401);

    banco.limpar();
    await abrir('/antigas/systa', 'SUPER_ADMIN').expect(401);
  });

  describe('GET /auth/me', () => {
    const eu = async () => (await abrir('/auth/me').expect(200)).body.data;

    const TUDO_MENOS_SIGILOSOS = [
      'VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'GERENCIAR_ARQUIVOS',
      'EXCLUIR', 'GERENCIAR_LIXEIRA', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO', 'TRANSFERIR_RECOLHER',
      'APROVAR_EXCLUSAO',
    ];

    it('should tell, for each departamento, the perfil and what it allows there', async () => {
      const gestor = noDepartamento(fin, ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR']);
      const consulta = noDepartamento(rh, ['VISUALIZAR']);

      const { departamentos } = await eu();

      expect(departamentos).toEqual([
        {
          id: fin.id, nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde',
          perfil: { id: gestor.id, nome: gestor.nome }, permissoes: ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR'],
        },
        {
          id: rh.id, nome: 'RH', sigla: 'RH', icone: null, cor: null,
          perfil: { id: consulta.id, nome: consulta.nome }, permissoes: ['VISUALIZAR'],
        },
      ]);
    });

    it('should leave out the departamentos without a perfil and the inactive ones', async () => {
      expect((await eu()).departamentos).toEqual([]);

      noDepartamento(fin, ['VISUALIZAR']);
      noDepartamento(rh, ['VISUALIZAR']);
      rh.isActive = false;

      expect((await eu()).departamentos).toMatchObject([{ id: fin.id }]);
    });

    it('should tell whether there is an inactive departamento whose items the person sees', async () => {
      noDepartamento(fin, ['VISUALIZAR']);
      expect((await eu()).veDepartamentoInativo).toBe(false);

      rh.isActive = false;
      expect((await eu()).veDepartamentoInativo).toBe(false);

      fin.isActive = false;
      expect(await eu()).toMatchObject({ departamentos: [], veDepartamentoInativo: true });
    });

    it.each<[string, () => void]>([
      ['a perfil da empresa with "Acessar todos os departamentos"', () => naEmpresa(undefined, ['ACESSAR_TODOS_DEPARTAMENTOS'])],
      ['the Super Admin', () => { ana.role = 'SUPER_ADMIN'; }],
    ])('should give %s every active departamento, without "Acessar sigilosos"', async (_quem, preparar) => {
      preparar();
      banco.inserir(Department, { nome: 'Antigo', sigla: 'ANT', isActive: false });

      expect((await eu()).departamentos).toMatchObject([
        { id: fin.id, perfil: null, permissoes: TUDO_MENOS_SIGILOSOS },
        { id: rh.id, perfil: null, permissoes: TUDO_MENOS_SIGILOSOS },
      ]);
    });

    it('should add up what comes from the empresa and from the perfil in the departamento', async () => {
      naEmpresa(undefined, ['ACESSAR_TODOS_DEPARTAMENTOS']);
      const perfil = noDepartamento(rh, ['VISUALIZAR', 'ACESSAR_SIGILOSOS']);

      expect((await eu()).departamentos).toMatchObject([
        { id: fin.id, perfil: null, permissoes: TUDO_MENOS_SIGILOSOS },
        { id: rh.id, perfil: { id: perfil.id }, permissoes: [...TUDO_MENOS_SIGILOSOS, 'ACESSAR_SIGILOSOS'] },
      ]);
    });

    it('should follow the permission, and not the perfil Administrador, to give every departamento', async () => {
      naEmpresa(PERFIL_PRONTO.ADMINISTRADOR, ['EDITAR_CONFIGURACOES']);

      expect(await eu()).toMatchObject({ role: 'ADMIN', departamentos: [] });
    });

    it('should show a change of perfil in the next request', async () => {
      const perfil = noDepartamento(fin, ['VISUALIZAR', 'PROTOCOLAR']);
      expect((await eu()).departamentos).toMatchObject([{ permissoes: ['VISUALIZAR', 'PROTOCOLAR'] }]);

      perfil.permissoes = ['VISUALIZAR'];

      expect((await eu()).departamentos).toMatchObject([{ permissoes: ['VISUALIZAR'] }]);
    });

    it('should tell which permissions the perfil da empresa gives', async () => {
      expect(await eu()).toMatchObject({ permissoesDaEmpresa: [] });

      naEmpresa(undefined, ['GERENCIAR_DEPARTAMENTOS']);
      noDepartamento(fin, ['VISUALIZAR']);

      expect(await eu()).toMatchObject({ permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] });
    });

    it('should tell the Super Admin every permission of the empresa', async () => {
      ana.role = 'SUPER_ADMIN';

      expect(await eu()).toMatchObject({ permissoesDaEmpresa: [...PERMISSOES_DA_EMPRESA] });
    });
  });
});
