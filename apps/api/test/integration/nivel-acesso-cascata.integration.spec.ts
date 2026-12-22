import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { FindOperator } from 'typeorm';
import { Arquivo, Department } from '@ged/database';
import type { NivelAcesso } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ArquivosController } from '@/modules/arquivos/arquivos.controller';
import { ArquivosService, ARQUIVO_REPOSITORY } from '@/modules/arquivos/arquivos.service';
import { CreateArquivoUseCase } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { DossiesController } from '@/modules/dossies/dossies.controller';
import { DossiesService, DOSSIE_REPOSITORY } from '@/modules/dossies/dossies.service';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ClassesService } from '@/modules/classes/classes.service';
import { EnderecamentoService } from '@/modules/enderecamento/enderecamento.service';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT_ID = '0b9a2f7e-3c1d-4e5f-8a6b-7c8d9e0f1a2b';
const ARQUIVO_1 = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const ARQUIVO_2 = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';

type Linha = Record<string, unknown> & { readonly id: string };
type Tabela = 'Arquivo' | 'Dossie' | 'Document' | 'DocumentAccessDepartment' | 'DocumentAccessUser';

/**
 * Banco em memória: os repositórios e o EntityManager falsos leem e escrevem nas mesmas
 * tabelas, então o efeito da cascata é observável pelas rotas GET.
 */
class BancoEmMemoria {
  readonly tabelas: Record<Tabela, Linha[]> = {
    Arquivo: [],
    Dossie: [],
    Document: [],
    DocumentAccessDepartment: [],
    DocumentAccessUser: [],
  };

  private sequencia = 0;

  limpar(): void {
    for (const nome of Object.keys(this.tabelas) as Tabela[]) {
      this.tabelas[nome] = [];
    }
  }

  inserir(tabela: Tabela, linha: Record<string, unknown>): Linha {
    this.sequencia += 1;
    const nova: Linha = { id: `${tabela.toLowerCase()}-gerado-${this.sequencia}`, ...linha };
    this.tabelas[tabela].push(nova);
    return nova;
  }

  buscar(tabela: Tabela, criterio: Record<string, unknown> = {}): Linha[] {
    return this.tabelas[tabela].filter((linha) => corresponde(linha, criterio));
  }

  atualizar(tabela: Tabela, criterio: Record<string, unknown>, dados: Record<string, unknown>): void {
    for (const linha of this.buscar(tabela, criterio)) {
      Object.assign(linha, dados);
    }
  }

  remover(tabela: Tabela, criterio: Record<string, unknown>): void {
    this.tabelas[tabela] = this.tabelas[tabela].filter((linha) => !corresponde(linha, criterio));
  }
}

function corresponde(linha: Linha, criterio: Record<string, unknown>): boolean {
  return Object.entries(criterio).every(([campo, esperado]) => {
    if (esperado instanceof FindOperator) {
      const valores: unknown = esperado.value;
      return esperado.type === 'in' && Array.isArray(valores) && valores.includes(linha[campo]);
    }
    return linha[campo] === esperado;
  });
}

function nomeDaTabela(entidade: { readonly name: string }): Tabela {
  const tabelas: readonly Tabela[] = [
    'Arquivo',
    'Dossie',
    'Document',
    'DocumentAccessDepartment',
    'DocumentAccessUser',
  ];
  const encontrada = tabelas.find((tabela) => tabela === entidade.name);
  if (!encontrada) throw new Error(`Entidade sem tabela no banco em memória: ${entidade.name}`);
  return encontrada;
}

function criterioDe(alvo: string | Record<string, unknown>): Record<string, unknown> {
  return typeof alvo === 'string' ? { id: alvo } : alvo;
}

describe('Nível de acesso em cascata (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  const banco = new BancoEmMemoria();
  const auditLogs = { log: jest.fn().mockResolvedValue({}) };

  const permissoesDoViewer = new Set(['ARQUIVOS_MANAGE', 'DOSSIES_MANAGE']);
  const permissionChecker = {
    hasPermission: jest.fn((_userId: string, nome: string) => Promise.resolve(permissoesDoViewer.has(nome))),
  };

  function makeToken(): string {
    return jwtService.sign({ sub: 'admin-1', email: 'admin@ged.local', role: 'ADMIN' });
  }

  /** Gestor de arquivos/dossiês sem a permissão de gerenciar nível de acesso. */
  function makeViewerToken(): string {
    return jwtService.sign({ sub: 'viewer-1', email: 'viewer@ged.local', role: 'VIEWER' });
  }

  function criarArquivo(nivelAcesso: NivelAcesso, id = ARQUIVO_1): void {
    banco.tabelas.Arquivo.push({
      id,
      codigo: '2026/0001',
      nome: 'Arquivo de contratos',
      departamento: { nome: 'Financeiro' },
      descricao: null,
      status: 'ABERTO',
      departamentoId: DEPT_ID,
      nivelAcesso,
    });
  }

  function criarDossie(id: string, nivelAcesso: NivelAcesso, arquivoId: string | null): void {
    banco.tabelas.Dossie.push({
      id,
      nome: `Dossiê ${id}`,
      descricao: null,
      isActive: true,
      departamentoId: DEPT_ID,
      arquivoId,
      nivelAcesso,
    });
  }

  function criarDocumento(id: string, nivelAcesso: NivelAcesso, dossieId: string): void {
    banco.tabelas.Document.push({
      id,
      nome: `Documento ${id}`,
      departamentoId: DEPT_ID,
      dossieId,
      nivelAcesso,
      criadoPor: 'autor-1',
    });
  }

  function nivelDe(tabela: Tabela, id: string): unknown {
    return banco.buscar(tabela, { id })[0]?.nivelAcesso;
  }

  beforeAll(async () => {
    const manager = {
      find: jest.fn((entidade: { name: string }, opcoes?: { where?: Record<string, unknown> }) =>
        Promise.resolve(banco.buscar(nomeDaTabela(entidade), opcoes?.where)),
      ),
      findOne: jest.fn((entidade: { name: string }, opcoes: { where: Record<string, unknown> }) =>
        Promise.resolve(banco.buscar(nomeDaTabela(entidade), opcoes.where)[0] ?? null),
      ),
      update: jest.fn(
        (entidade: { name: string }, alvo: string | Record<string, unknown>, dados: Record<string, unknown>) => {
          banco.atualizar(nomeDaTabela(entidade), criterioDe(alvo), dados);
          return Promise.resolve({ affected: 1 });
        },
      ),
      delete: jest.fn((entidade: { name: string }, alvo: Record<string, unknown>) => {
        banco.remover(nomeDaTabela(entidade), alvo);
        return Promise.resolve({ affected: 1 });
      }),
      create: jest.fn((_entidade: unknown, dados: Record<string, unknown>) => dados),
      save: jest.fn((entidade: { name: string }, dados: Record<string, unknown> | Record<string, unknown>[]) => {
        const linhas = Array.isArray(dados) ? dados : [dados];
        const salvas = linhas.map((linha) => banco.inserir(nomeDaTabela(entidade), linha));
        return Promise.resolve(Array.isArray(dados) ? salvas : salvas[0]);
      }),
    };
    const dataSource = {
      manager,
      transaction: jest.fn((trabalho: (m: typeof manager) => Promise<unknown>) => trabalho(manager)),
    };

    const arquivoRepository = {
      findAll: jest.fn(),
      findById: jest.fn((id: string) => Promise.resolve(banco.buscar('Arquivo', { id })[0] ?? null)),
      update: jest.fn((id: string, dados: Record<string, unknown>) => {
        banco.atualizar('Arquivo', { id }, dados);
        return Promise.resolve(banco.buscar('Arquivo', { id })[0]);
      }),
      delete: jest.fn(),
      findDepartamentoIds: jest.fn().mockResolvedValue([]),
      findDepartamentoIdsByArquivos: jest.fn().mockResolvedValue(new Map()),
      syncDepartamentos: jest.fn().mockResolvedValue(undefined),
      countDossiesByArquivo: jest.fn().mockResolvedValue(new Map()),
    };
    const dossieRepository = {
      findAll: jest.fn(),
      findById: jest.fn((id: string) => Promise.resolve(banco.buscar('Dossie', { id })[0] ?? null)),
      create: jest.fn((dados: Record<string, unknown>) =>
        Promise.resolve(banco.inserir('Dossie', { isActive: true, descricao: null, ...dados })),
      ),
      update: jest.fn((id: string, dados: Record<string, unknown>) => {
        banco.atualizar('Dossie', { id }, dados);
        return Promise.resolve(banco.buscar('Dossie', { id })[0]);
      }),
      delete: jest.fn(),
      countDocumentsByDossie: jest.fn().mockResolvedValue(new Map()),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: '1h' } }),
      ],
      controllers: [ArquivosController, DossiesController],
      providers: [
        ArquivosService,
        DossiesService,
        NivelAcessoCascataService,
        { provide: ModoUsoService, useValue: { permite: jest.fn().mockResolvedValue(true) } },
        // Classe fora do escopo deste teste (coberta em classificacao-documentos-dossies).
        { provide: ClassesService, useValue: { resolverClassificacao: jest.fn() } },
        { provide: EnderecamentoService, useValue: { assertExiste: jest.fn() } },
        { provide: ARQUIVO_REPOSITORY, useValue: arquivoRepository },
        { provide: DOSSIE_REPOSITORY, useValue: dossieRepository },
        { provide: CreateArquivoUseCase, useValue: { execute: jest.fn() } },
        {
          provide: getRepositoryToken(Arquivo),
          useValue: {
            findOne: jest.fn((opcoes: { where: { id: string } }) =>
              Promise.resolve(banco.buscar('Arquivo', { id: opcoes.where.id })[0] ?? null),
            ),
          },
        },
        {
          provide: getRepositoryToken(Department),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: DEPT_ID }), find: jest.fn() },
        },
        { provide: getDataSourceToken(), useValue: dataSource },
        // O VIEWER dos testes de permissão é do departamento dono: o 403 vem da falta de permissão.
        {
          provide: UserDepartmentsService,
          useValue: { findByUserId: jest.fn().mockResolvedValue([{ departamentoId: DEPT_ID }]) },
        },
        { provide: AuditLogsService, useValue: auditLogs },
        { provide: USER_PERMISSIONS_SERVICE, useValue: permissionChecker },
        RolesGuard,
        PermissionsGuard,
        JwtStrategy,
        Reflector,
        { provide: APP_GUARD, useFactory: (r: Reflector) => new JwtAuthGuard(r), inject: [Reflector] },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();

    jwtService = moduleRef.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    banco.limpar();
    auditLogs.log.mockClear();
  });

  describe('rejeição de filho menos restrito que o pai', () => {
    it('should reject a dossiê less restricted than its arquivo when updating', async () => {
      criarArquivo('RESTRITO');
      criarDossie('dossie-1', 'RESTRITO', ARQUIVO_1);

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'PUBLICO' })
        .expect(400);

      expect(body.success).toBe(false);
      expect(body.error.message).toBe(
        'O nível de acesso do dossiê não pode ser menos restrito que o do arquivo que o contém (Restrito)',
      );
      expect(nivelDe('Dossie', 'dossie-1')).toBe('RESTRITO');
    });

    it('should reject creating a dossiê less restricted than its arquivo', async () => {
      criarArquivo('SIGILOSO');

      const { body } = await request(app.getHttpServer())
        .post('/dossies')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nome: 'Contratos', departamentoId: DEPT_ID, arquivoId: ARQUIVO_1, nivelAcesso: 'RESTRITO' })
        .expect(400);

      expect(body.error.message).toBe(
        'O nível de acesso do dossiê não pode ser menos restrito que o do arquivo que o contém (Sigiloso)',
      );
      expect(banco.tabelas.Dossie).toHaveLength(0);
    });

    it('should create the dossiê with the arquivo level when none is informed and the arquivo is more restricted', async () => {
      criarArquivo('SIGILOSO');

      const { body } = await request(app.getHttpServer())
        .post('/dossies')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nome: 'Contratos', departamentoId: DEPT_ID, arquivoId: ARQUIVO_1 })
        .expect(201);

      expect(body.data.nivelAcesso).toBe('SIGILOSO');
    });

    it('should reject moving a dossiê into an arquivo more restricted than it', async () => {
      criarArquivo('RESTRITO');
      criarArquivo('SIGILOSO', ARQUIVO_2);
      criarDossie('dossie-1', 'RESTRITO', ARQUIVO_1);

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ arquivoId: ARQUIVO_2 })
        .expect(400);

      expect(body.error.message).toBe(
        'O nível de acesso do dossiê não pode ser menos restrito que o do arquivo que o contém (Sigiloso)',
      );
      expect(banco.buscar('Dossie', { id: 'dossie-1' })[0]?.arquivoId).toBe(ARQUIVO_1);
    });
  });

  describe('permissão de gerenciar nível de acesso', () => {
    const MENSAGEM = 'Você não tem permissão para gerenciar o nível de acesso';

    it('should refuse raising an arquivo level without the permission and change nothing', async () => {
      criarArquivo('PUBLICO');
      criarDossie('dossie-1', 'PUBLICO', ARQUIVO_1);
      criarDocumento('doc-1', 'PUBLICO', 'dossie-1');

      const { body } = await request(app.getHttpServer())
        .patch(`/arquivos/${ARQUIVO_1}`)
        .set('Authorization', `Bearer ${makeViewerToken()}`)
        .send({ nome: 'Novo nome', nivelAcesso: 'SIGILOSO' })
        .expect(403);

      expect(body.error.message).toBe(MENSAGEM);
      expect(banco.buscar('Arquivo', { id: ARQUIVO_1 })[0]).toEqual(
        expect.objectContaining({ nome: 'Arquivo de contratos', nivelAcesso: 'PUBLICO' }),
      );
      expect(nivelDe('Dossie', 'dossie-1')).toBe('PUBLICO');
      expect(nivelDe('Document', 'doc-1')).toBe('PUBLICO');
    });

    it('should refuse changing a dossiê level without the permission and change nothing', async () => {
      criarDossie('dossie-1', 'RESTRITO', null);
      criarDocumento('doc-1', 'RESTRITO', 'dossie-1');

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeViewerToken()}`)
        .send({ nome: 'Outro nome', nivelAcesso: 'SIGILOSO' })
        .expect(403);

      expect(body.error.message).toBe(MENSAGEM);
      expect(banco.buscar('Dossie', { id: 'dossie-1' })[0]).toEqual(
        expect.objectContaining({ nome: 'Dossiê dossie-1', nivelAcesso: 'RESTRITO' }),
      );
      expect(nivelDe('Document', 'doc-1')).toBe('RESTRITO');
    });

    it('should refuse creating a dossiê with a non-default level without the permission', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/dossies')
        .set('Authorization', `Bearer ${makeViewerToken()}`)
        .send({ nome: 'Contratos', departamentoId: DEPT_ID, nivelAcesso: 'SIGILOSO' })
        .expect(403);

      expect(body.error.message).toBe(MENSAGEM);
      expect(banco.tabelas.Dossie).toHaveLength(0);
    });

    it('should allow editing other fields without the permission', async () => {
      criarDossie('dossie-1', 'RESTRITO', null);

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeViewerToken()}`)
        .send({ nome: 'Outro nome', nivelAcesso: 'RESTRITO' })
        .expect(200);

      expect(body.data.nome).toBe('Outro nome');
    });
  });

  describe('cascata a partir do arquivo', () => {
    it('should raise dossiês and documents below the new level when the arquivo is raised', async () => {
      criarArquivo('PUBLICO');
      criarDossie('dossie-publico', 'PUBLICO', ARQUIVO_1);
      criarDossie('dossie-sigiloso', 'SIGILOSO', ARQUIVO_1);
      criarDocumento('doc-publico', 'PUBLICO', 'dossie-publico');
      criarDocumento('doc-sigiloso', 'SIGILOSO', 'dossie-sigiloso');

      const { body } = await request(app.getHttpServer())
        .patch(`/arquivos/${ARQUIVO_1}`)
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'RESTRITO' })
        .expect(200);

      expect(body.data.nivelAcesso).toBe('RESTRITO');
      const dossie = await request(app.getHttpServer())
        .get('/dossies/dossie-publico')
        .set('Authorization', `Bearer ${makeToken()}`)
        .expect(200);
      expect(dossie.body.data.nivelAcesso).toBe('RESTRITO');
      expect(nivelDe('Dossie', 'dossie-sigiloso')).toBe('SIGILOSO');
      expect(nivelDe('Document', 'doc-publico')).toBe('RESTRITO');
      expect(nivelDe('Document', 'doc-sigiloso')).toBe('SIGILOSO');

      const cascata = auditLogs.log.mock.calls
        .map(([entrada]: [Record<string, unknown>]) => entrada)
        .filter((entrada) => entrada.acao === 'ELEVAR_NIVEL_ACESSO_EM_CASCATA');
      const origem = { entidade: 'Arquivo', entidadeId: ARQUIVO_1 };
      expect(cascata).toEqual([
        expect.objectContaining({
          entidade: 'Dossie',
          entidadeId: 'dossie-publico',
          dadosAnteriores: { nivelAcesso: 'PUBLICO' },
          dadosNovos: { nivelAcesso: 'RESTRITO', origem },
        }),
        expect.objectContaining({
          entidade: 'Document',
          entidadeId: 'doc-publico',
          dadosAnteriores: { nivelAcesso: 'PUBLICO' },
          dadosNovos: { nivelAcesso: 'RESTRITO', origem },
        }),
      ]);
    });

    it('should keep dossiês and documents unchanged when the arquivo is lowered', async () => {
      criarArquivo('SIGILOSO');
      criarDossie('dossie-1', 'SIGILOSO', ARQUIVO_1);
      criarDocumento('doc-1', 'SIGILOSO', 'dossie-1');

      const { body } = await request(app.getHttpServer())
        .patch(`/arquivos/${ARQUIVO_1}`)
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'PUBLICO' })
        .expect(200);

      expect(body.data.nivelAcesso).toBe('PUBLICO');
      expect(nivelDe('Dossie', 'dossie-1')).toBe('SIGILOSO');
      expect(nivelDe('Document', 'doc-1')).toBe('SIGILOSO');
      expect(
        auditLogs.log.mock.calls.filter(([e]: [Record<string, unknown>]) => e.acao === 'ELEVAR_NIVEL_ACESSO_EM_CASCATA'),
      ).toEqual([]);
    });

    it('should reject changing the level of a closed arquivo', async () => {
      criarArquivo('PUBLICO');
      banco.atualizar('Arquivo', { id: ARQUIVO_1 }, { status: 'ENCERRADO' });

      await request(app.getHttpServer())
        .patch(`/arquivos/${ARQUIVO_1}`)
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'SIGILOSO' })
        .expect(409);

      expect(nivelDe('Arquivo', ARQUIVO_1)).toBe('PUBLICO');
    });
  });

  describe('cascata a partir do dossiê', () => {
    it('should raise only the documents below the new level when the dossiê is raised', async () => {
      criarDossie('dossie-1', 'PUBLICO', null);
      criarDocumento('doc-publico', 'PUBLICO', 'dossie-1');
      criarDocumento('doc-sigiloso', 'SIGILOSO', 'dossie-1');

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'RESTRITO' })
        .expect(200);

      expect(body.data.nivelAcesso).toBe('RESTRITO');
      expect(nivelDe('Document', 'doc-publico')).toBe('RESTRITO');
      expect(nivelDe('Document', 'doc-sigiloso')).toBe('SIGILOSO');
    });

    it('should record each cascaded change in the audit log', async () => {
      criarDossie('dossie-1', 'PUBLICO', null);
      criarDocumento('doc-publico', 'PUBLICO', 'dossie-1');
      criarDocumento('doc-sigiloso', 'SIGILOSO', 'dossie-1');

      await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'RESTRITO' })
        .expect(200);

      const cascata = auditLogs.log.mock.calls
        .map(([entrada]: [Record<string, unknown>]) => entrada)
        .filter((entrada) => entrada.acao === 'ELEVAR_NIVEL_ACESSO_EM_CASCATA');
      expect(cascata).toEqual([
        expect.objectContaining({
          usuarioId: 'admin-1',
          entidade: 'Document',
          entidadeId: 'doc-publico',
          dadosAnteriores: { nivelAcesso: 'PUBLICO' },
          dadosNovos: { nivelAcesso: 'RESTRITO', origem: { entidade: 'Dossie', entidadeId: 'dossie-1' } },
        }),
      ]);
    });

    it('should keep the documents unchanged when the dossiê is lowered', async () => {
      criarDossie('dossie-1', 'SIGILOSO', null);
      criarDocumento('doc-sigiloso', 'SIGILOSO', 'dossie-1');

      const { body } = await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'PUBLICO' })
        .expect(200);

      expect(body.data.nivelAcesso).toBe('PUBLICO');
      expect(nivelDe('Document', 'doc-sigiloso')).toBe('SIGILOSO');
    });

    it('should drop department grants and grant the author when a document becomes Sigiloso', async () => {
      criarDossie('dossie-1', 'RESTRITO', null);
      criarDocumento('doc-restrito', 'RESTRITO', 'dossie-1');
      banco.tabelas.DocumentAccessDepartment.push({ id: 'g-1', documentId: 'doc-restrito', departamentoId: 'dept-2' });

      await request(app.getHttpServer())
        .patch('/dossies/dossie-1')
        .set('Authorization', `Bearer ${makeToken()}`)
        .send({ nivelAcesso: 'SIGILOSO' })
        .expect(200);

      expect(nivelDe('Document', 'doc-restrito')).toBe('SIGILOSO');
      expect(banco.buscar('DocumentAccessDepartment', { documentId: 'doc-restrito' })).toEqual([]);
      expect(banco.buscar('DocumentAccessUser', { documentId: 'doc-restrito' })).toEqual([
        expect.objectContaining({ documentId: 'doc-restrito', usuarioId: 'autor-1' }),
      ]);
    });
  });
});
