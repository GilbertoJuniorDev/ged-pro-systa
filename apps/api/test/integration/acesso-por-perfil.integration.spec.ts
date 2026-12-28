import { Controller, Get, UseGuards, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Department, Perfil, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, type CodigoPermissao, type Role } from '@ged/types';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AcessoModule } from '@/modules/acesso/acesso.module';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AuthController } from '@/modules/auth/auth.controller';
import { AuthService } from '@/modules/auth/auth.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { DepartmentsService } from '@/modules/departments/departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

// Uma rota por permissão antiga, com as mesmas guardas dos controllers ainda não migrados.
@Controller('antigas')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
class RotasAntigasController {
  @Get('admin') @Roles('ADMIN') admin(): string { return 'ok'; }
  @Get('systa') @Roles('SUPER_ADMIN') systa(): string { return 'ok'; }
  @Get('DOCUMENTS_CREATE') @Permissions('DOCUMENTS_CREATE') a(): string { return 'ok'; }
  @Get('DOCUMENTS_EDIT') @Permissions('DOCUMENTS_EDIT') b(): string { return 'ok'; }
  @Get('DOCUMENTS_DELETE') @Permissions('DOCUMENTS_DELETE') c(): string { return 'ok'; }
  @Get('DOCUMENTS_APPROVE_DELETE') @Permissions('DOCUMENTS_APPROVE_DELETE') d(): string { return 'ok'; }
  @Get('DOCUMENTS_CLASSIFY') @Permissions('DOCUMENTS_CLASSIFY') e(): string { return 'ok'; }
  @Get('DOCUMENTS_MANAGE_CONFIDENTIALITY') @Permissions('DOCUMENTS_MANAGE_CONFIDENTIALITY') f(): string { return 'ok'; }
  @Get('DOSSIES_MANAGE') @Permissions('DOSSIES_MANAGE') g(): string { return 'ok'; }
  @Get('ARQUIVOS_MANAGE') @Permissions('ARQUIVOS_MANAGE') h(): string { return 'ok'; }
  @Get('DOCUMENT_SERIES_MANAGE') @Permissions('DOCUMENT_SERIES_MANAGE') i(): string { return 'ok'; }
  @Get('SETTINGS_VIEW') @Permissions('SETTINGS_VIEW') j(): string { return 'ok'; }
  @Get('SETTINGS_EDIT') @Permissions('SETTINGS_EDIT') k(): string { return 'ok'; }
  @Get('MODO_USO_CHANGE') @Permissions('MODO_USO_CHANGE') l(): string { return 'ok'; }
  @Get('CADASTRADA_PELA_TELA') @Permissions('CADASTRADA_PELA_TELA') m(): string { return 'ok'; }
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
        PermissionsGuard,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: AuthService, useValue: {} },
        { provide: AuditLogsService, useValue: {} },
        { provide: ModoUsoService, useValue: { obterModoAtual: () => Promise.resolve({ modoUso: 'GED' }) } },
        { provide: DepartmentsService, useValue: { findAllActive: () => Promise.resolve([fin, rh]) } },
        {
          provide: UserDepartmentsService,
          useValue: {
            findByUserId: (usuarioId: string) =>
              banco.manager.find(UserDepartment, { where: { usuarioId }, relations: { departamento: true } }),
          },
        },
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
    fin = banco.inserir(Department, { nome: 'Financeiro', sigla: 'FIN', isActive: true });
    rh = banco.inserir(Department, { nome: 'RH', sigla: 'RH', isActive: true });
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
        `Bearer ${app.get(JwtService).sign({ sub: ana.id, email: ana.email, role: papelNoToken })}`,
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

  it.each<[string, CodigoPermissao, 'empresa' | 'departamento']>([
    ['DOCUMENTS_CREATE', 'PROTOCOLAR', 'departamento'],
    ['DOCUMENTS_EDIT', 'EDITAR_DOCUMENTOS', 'departamento'],
    ['DOCUMENTS_DELETE', 'EXCLUIR', 'departamento'],
    ['DOCUMENTS_APPROVE_DELETE', 'APROVAR_EXCLUSAO', 'departamento'],
    ['DOCUMENTS_CLASSIFY', 'CLASSIFICAR', 'departamento'],
    ['DOCUMENTS_MANAGE_CONFIDENTIALITY', 'GERENCIAR_NIVEL_ACESSO', 'departamento'],
    ['DOSSIES_MANAGE', 'GERENCIAR_DOSSIES', 'departamento'],
    ['ARQUIVOS_MANAGE', 'GERENCIAR_ARQUIVOS', 'departamento'],
    ['DOCUMENT_SERIES_MANAGE', 'GERENCIAR_CLASSIFICACAO', 'empresa'],
    ['SETTINGS_VIEW', 'EDITAR_CONFIGURACOES', 'empresa'],
    ['SETTINGS_EDIT', 'EDITAR_CONFIGURACOES', 'empresa'],
    ['MODO_USO_CHANGE', 'TROCAR_MODO_USO', 'empresa'],
  ])('should open what asked for %s only to a perfil with %s', async (antiga, equivalente, escopo) => {
    await abrir(`/antigas/${antiga}`).expect(403);
    const perfil = escopo === 'empresa' ? naEmpresa(undefined, []) : noDepartamento(rh, ['VISUALIZAR']);
    await abrir(`/antigas/${antiga}`).expect(403);

    perfil.permissoes = [equivalente];

    await abrir(`/antigas/${antiga}`).expect(200);
  });

  it('should give what every departamento allows to a perfil that reaches all of them', async () => {
    naEmpresa(undefined, ['ACESSAR_TODOS_DEPARTAMENTOS']);

    await abrir('/antigas/DOCUMENTS_CREATE').expect(200);
    await abrir('/antigas/DOCUMENT_SERIES_MANAGE').expect(403);
    await abrir('/antigas/admin').expect(403);
  });

  it('should never match a permission registered on the old screen', async () => {
    noDepartamento(fin, ['VISUALIZAR']);

    await abrir('/antigas/CADASTRADA_PELA_TELA').expect(403);
  });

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
    await abrir('/antigas/DOCUMENTS_CREATE').expect(200);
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

    it('should tell the old screens what the perfis allow', async () => {
      noDepartamento(fin, ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR']);
      noDepartamento(rh, ['VISUALIZAR', 'GERENCIAR_DOSSIES']);

      expect(await eu()).toMatchObject({
        role: 'VIEWER',
        permissoes: ['DOCUMENTS_CREATE', 'DOSSIES_MANAGE'],
        modulos: ['documentos'],
        departamentos: [{ id: fin.id }, { id: rh.id }],
      });
    });

    it('should open the documentos to who only consults them, and nothing to who has no perfil', async () => {
      expect(await eu()).toMatchObject({ permissoes: [], modulos: [] });

      noDepartamento(fin, ['VISUALIZAR', 'BAIXAR']);

      expect(await eu()).toMatchObject({ permissoes: [], modulos: ['documentos'] });
    });

    it('should answer the papel of now, not the one in the token', async () => {
      naEmpresa(PERFIL_PRONTO.ADMINISTRADOR, ['EDITAR_CONFIGURACOES', 'ACESSAR_TODOS_DEPARTAMENTOS']);

      expect(await eu()).toMatchObject({ role: 'ADMIN', modulos: ['documentos', 'settings'] });
    });
  });
});
