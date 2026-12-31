import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ARQUIVO_STATUS, type Arquivo, Department, NIVEL_ACESSO, SUPORTE_ARQUIVO } from '@ged/database';
import type { DepartamentoAdicionalDto, PermissaoDoDepartamento } from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AtualizarArquivoUseCase } from '@/modules/arquivos/use-cases/atualizar-arquivo.use-case';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService } from '@/modules/classes/classes.service';
import { podeNoArquivo } from '@/modules/acesso/acesso-ao-arquivo-e-dossie';
import { ArquivosController } from '@/modules/arquivos/arquivos.controller';
import { ArquivosService, ARQUIVO_REPOSITORY } from '@/modules/arquivos/arquivos.service';
import type {
  ConsultaDeArquivos,
  DossiesNoArquivo,
  IArquivoRepository,
  PaginatedArquivos,
  ResponsavelArquivo,
  UpdateArquivoData,
} from '@/modules/arquivos/interfaces/arquivo-repository.interface';
import {
  CreateArquivoUseCase,
  type CreateArquivoData,
} from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import {
  EnderecamentoService,
  ENDERECAMENTO_REPOSITORY,
} from '@/modules/enderecamento/enderecamento.service';
import { InMemoryEnderecamentoRepository } from '../fakes/enderecamento.fakes';
import { bancoComPermissoes, contaDoTokenEm } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT_A = '11111111-1111-4111-8111-111111111111';
const DEPT_B = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MARIA_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INATIVO_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const VIEWER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OUTRO_DEPT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';

type ArquivoRow = Omit<Arquivo, 'enderecamento'>;

interface Usuario {
  readonly id: string;
  readonly nome: string;
  readonly ativo: boolean;
  readonly departamentoIds: readonly string[];
}

const USUARIOS: readonly Usuario[] = [
  { id: ADMIN_ID, nome: 'Ana Admin', ativo: true, departamentoIds: [] },
  { id: MARIA_ID, nome: 'Maria Souza', ativo: true, departamentoIds: [DEPT_A] },
  { id: INATIVO_ID, nome: 'Inativo', ativo: false, departamentoIds: [DEPT_A] },
  { id: VIEWER_ID, nome: 'Vitor Viewer', ativo: true, departamentoIds: [DEPT_A] },
  { id: OUTRO_DEPT_ID, nome: 'Otto Outro', ativo: true, departamentoIds: [DEPT_B] },
];

// Ativo e (sem restrição ou) com algum departamento em comum.
function disponivel(usuario: Usuario, departamentoIds: readonly string[] | null): boolean {
  return (
    usuario.ativo &&
    (departamentoIds === null || usuario.departamentoIds.some((d) => departamentoIds.includes(d)))
  );
}

// Fake em memória do repositório de Arquivos, com o mesmo filtro de escopo do real.
class InMemoryArquivoRepository implements IArquivoRepository {
  readonly rows = new Map<string, ArquivoRow>();

  async findAll(filter: ConsultaDeArquivos): Promise<PaginatedArquivos> {
    const data = [...this.rows.values()].filter((a) => {
      if (filter.departamentoId && a.departamentoId !== filter.departamentoId) return false;
      if (!podeNoArquivo(filter.acesso, 'VISUALIZAR', { departamentoId: a.departamentoId, departamentosAdicionais: [] })) {
        return false;
      }
      if (filter.status && a.status !== filter.status) return false;
      if (filter.nivelAcesso && !filter.nivelAcesso.includes(a.nivelAcesso)) return false;
      if (filter.enderecamentoIds) {
        return a.enderecamentoId !== null && filter.enderecamentoIds.includes(a.enderecamentoId);
      }
      return true;
    }) as Arquivo[];
    return { data, total: data.length, page: filter.page ?? 1, limit: filter.limit ?? 20 };
  }

  async count(filter: ConsultaDeArquivos): Promise<number> {
    return (await this.findAll(filter)).total;
  }

  async findById(id: string): Promise<Arquivo | null> {
    return (this.rows.get(id) as Arquivo | undefined) ?? null;
  }

  async findIdsEncerrados(): Promise<string[]> {
    throw new Error('não usado');
  }

  async update(id: string, data: UpdateArquivoData): Promise<Arquivo> {
    const current = this.rows.get(id);
    if (!current) throw new Error('not found');
    const next = { ...current, ...data };
    if (data.responsavelId !== undefined) next.responsavel = responsavel(data.responsavelId);
    this.rows.set(id, next);
    return next as Arquivo;
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }

  async findAdicionais(): Promise<DepartamentoAdicionalDto[]> {
    return [];
  }

  async findAdicionaisByArquivos(): Promise<Map<string, DepartamentoAdicionalDto[]>> {
    return new Map();
  }

  async syncAdicionais(): Promise<void> {}

  async countDossiesByArquivo(): Promise<Map<string, DossiesNoArquivo>> {
    return new Map();
  }

  async findDossiesAbertos(): Promise<[]> {
    return [];
  }

  async encerrar(): Promise<Arquivo> {
    throw new Error('não usado');
  }

  async temDocumentoForaDaFaseCorrente(): Promise<boolean> {
    return false;
  }

  async temDocumentoOculto(): Promise<boolean> {
    return false;
  }

  async findResponsavel(
    id: string,
    departamentoIds: readonly string[] | null,
  ): Promise<ResponsavelArquivo | null> {
    const usuario = USUARIOS.find((u) => u.id === id && disponivel(u, departamentoIds));
    return usuario ? { id: usuario.id, nome: usuario.nome } : null;
  }

  async findResponsaveisDisponiveis(
    departamentoIds: readonly string[] | null,
  ): Promise<ResponsavelArquivo[]> {
    return USUARIOS.filter((u) => disponivel(u, departamentoIds)).map((u) => ({
      id: u.id,
      nome: u.nome,
    }));
  }
}

function responsavel(id: string | null): ArquivoRow['responsavel'] {
  const usuario = USUARIOS.find((u) => u.id === id);
  return usuario ? ({ id: usuario.id, name: usuario.nome } as ArquivoRow['responsavel']) : null;
}

describe('Arquivo no Endereçamento (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let arquivos: InMemoryArquivoRepository;
  let enderecamentos: InMemoryEnderecamentoRepository;
  // O que o perfil do usuário no departamento A permite; sem dizer, tudo.
  let permissoes: readonly PermissaoDoDepartamento[] | undefined;
  let seq: number;

  function tokenAdmin(): string {
    return `Bearer ${jwtService.sign({ sub: ADMIN_ID, email: 'a@ged.local' })}`;
  }

  // usuário que gerencia os Arquivos do departamento A.
  function tokenViewer(): string {
    return `Bearer ${jwtService.sign({ sub: VIEWER_ID, email: 'v@ged.local' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function local(
    nivel: 'PREDIO' | 'SALA' | 'ESTANTE' | 'PRATELEIRA' | 'CAIXA',
    nome: string,
    paiId: string | null = null,
  ): Promise<string> {
    const no = await enderecamentos.create({ nivel, nome, nomeNormalizado: nome.toLowerCase(), paiId });
    return no.id;
  }

  function arquivo(overrides: Partial<ArquivoRow> = {}): ArquivoRow {
    seq += 1;
    const row: ArquivoRow = {
      id: `55555555-5555-4555-8555-${String(seq).padStart(12, '0')}`,
      codigo: `FIN-2026-${String(seq).padStart(3, '0')}`,
      ano: 2026,
      sequencia: seq,
      nome: `Arquivo ${seq}`,
      descricao: null,
      status: ARQUIVO_STATUS.ABERTO,
      dataEncerramento: null,
      encerradoPorId: null,
      enderecamentoId: null,
      suporte: SUPORTE_ARQUIVO.FISICO,
      responsavelId: null,
      responsavel: null,
      dataAbertura: '2026-01-10',
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      departamentoId: DEPT_A,
      departamento: { nome: 'Financeiro' } as Department,
      createdAt: new Date('2026-01-10T00:00:00Z'),
      updatedAt: new Date('2026-01-10T00:00:00Z'),
      ...overrides,
    };
    arquivos.rows.set(row.id, row);
    return row;
  }

  // Persistência transacional (sequência do código) fora do escopo: grava o que o serviço decidiu.
  const createArquivoUseCase = {
    execute: jest.fn((data: CreateArquivoData) => {
      const row = arquivo({
        nome: data.nome,
        departamentoId: data.departamentoId,
        enderecamentoId: data.enderecamentoId,
        suporte: data.suporte,
        responsavelId: data.responsavelId,
        responsavel: responsavel(data.responsavelId),
        dataAbertura: data.dataAbertura,
        nivelAcesso: data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO,
      });
      return Promise.resolve(row as Arquivo);
    }),
  };

  beforeEach(async () => {
    seq = 0;
    arquivos = new InMemoryArquivoRepository();
    enderecamentos = new InMemoryEnderecamentoRepository();
    permissoes = undefined;

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ArquivosController],
      providers: [
        ArquivosService,
        EnderecamentoService,
        { provide: ARQUIVO_REPOSITORY, useValue: arquivos },
        { provide: ENDERECAMENTO_REPOSITORY, useValue: enderecamentos },
        { provide: CreateArquivoUseCase, useValue: createArquivoUseCase },
        { provide: getRepositoryToken(Department), useValue: { find: jest.fn().mockResolvedValue([]) } },
        {
          provide: AtualizarArquivoUseCase,
          useFactory: (repositorio: IArquivoRepository, cascata: NivelAcessoCascataService) =>
            new AtualizarArquivoUseCase(
              { transaction: (escrever: (manager: object) => unknown) => escrever({ findOne: () => Promise.resolve({}) }) } as never,
              repositorio,
              cascata,
            ),
          inject: [ARQUIVO_REPOSITORY, NivelAcessoCascataService],
        },
        {
          provide: NivelAcessoCascataService,
          useValue: { aplicarAoArquivo: jest.fn() },
        },
        { provide: ClassesService, useValue: {} },
        { provide: AuditLogsService, useValue: { log: jest.fn().mockResolvedValue(undefined) } },
        JwtStrategy,
        contaDoTokenEm((sub) => (sub === VIEWER_ID ? [DEPT_A] : 'TODOS'), () => permissoes),
        bancoComPermissoes({ [ADMIN_ID]: ['GERENCIAR_ENDERECAMENTO_TIPOS'], [VIEWER_ID]: ['GERENCIAR_ENDERECAMENTO_TIPOS'], [MARIA_ID]: [] }),
        Reflector,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('novos campos do Arquivo', () => {
    it('should create an Arquivo pointing to a local with suporte, responsável and data de abertura', async () => {
      const caixa = await local('CAIXA', 'Caixa 7');

      const { body } = await http()
        .post('/arquivos')
        .set('Authorization', tokenAdmin())
        .send({
          nome: 'Contratos 2026',
          departamentoId: DEPT_A,
          enderecamentoId: caixa,
          suporte: 'HIBRIDO',
          responsavelId: MARIA_ID,
          dataAbertura: '2026-03-02',
        })
        .expect(201);

      expect(body.data).toEqual(
        expect.objectContaining({
          enderecamentoId: caixa,
          suporte: 'HIBRIDO',
          responsavel: { id: MARIA_ID, nome: 'Maria Souza' },
          dataAbertura: '2026-03-02',
        }),
      );
      expect(body.data).not.toHaveProperty('predio');
    });

    it('should default to suporte físico, opened today, under the responsibility of its creator', async () => {
      const { body } = await http()
        .post('/arquivos')
        .set('Authorization', tokenAdmin())
        .send({ nome: 'Sem detalhes', departamentoId: DEPT_A })
        .expect(201);

      expect(body.data).toEqual(
        expect.objectContaining({
          enderecamentoId: null,
          suporte: 'FISICO',
          responsavel: { id: ADMIN_ID, nome: 'Ana Admin' },
          dataAbertura: hojeNoFusoDaInstancia(),
        }),
      );
    });

    it('should no longer accept the free-text location fields', async () => {
      await http()
        .post('/arquivos')
        .set('Authorization', tokenAdmin())
        .send({ nome: 'Texto livre', departamentoId: DEPT_A, predio: 'Sede' })
        .expect(400);
    });

    it('should refuse an unknown local, an inactive or unknown responsável and an invalid suporte', async () => {
      const base = { nome: 'Contratos', departamentoId: DEPT_A };
      for (const extra of [
        { enderecamentoId: INEXISTENTE },
        { responsavelId: INATIVO_ID },
        { responsavelId: INEXISTENTE },
        { suporte: 'PAPEL' },
        { dataAbertura: '02/03/2026' },
      ]) {
        await http().post('/arquivos').set('Authorization', tokenAdmin()).send({ ...base, ...extra }).expect(400);
      }
      expect(arquivos.rows.size).toBe(0);
    });

    it('should move the Arquivo to another local, change suporte and responsável, and clear the local', async () => {
      const sala = await local('SALA', 'Sala 1');
      const caixa = await local('CAIXA', 'Caixa 9', sala);
      const { id } = arquivo({ enderecamentoId: sala });

      const { body } = await http()
        .patch(`/arquivos/${id}`)
        .set('Authorization', tokenAdmin())
        .send({ enderecamentoId: caixa, suporte: 'DIGITAL', responsavelId: MARIA_ID, dataAbertura: '2025-12-01' })
        .expect(200);
      expect(body.data).toEqual(
        expect.objectContaining({
          enderecamentoId: caixa,
          suporte: 'DIGITAL',
          responsavel: { id: MARIA_ID, nome: 'Maria Souza' },
          dataAbertura: '2025-12-01',
        }),
      );

      await http()
        .patch(`/arquivos/${id}`)
        .set('Authorization', tokenAdmin())
        .send({ enderecamentoId: null })
        .expect(200);
      expect(arquivos.rows.get(id)?.enderecamentoId).toBeNull();

      await http()
        .patch(`/arquivos/${id}`)
        .set('Authorization', tokenAdmin())
        .send({ enderecamentoId: INEXISTENTE })
        .expect(400);
    });

    it('should list as responsáveis only active users sharing a department with a non-privileged manager', async () => {
      const { body } = await http()
        .get('/arquivos/responsaveis')
        .set('Authorization', tokenViewer())
        .expect(200);

      expect(body.data.map((r: { id: string }) => r.id).sort()).toEqual([MARIA_ID, VIEWER_ID].sort());
      expect(body.data).toContainEqual({ id: MARIA_ID, nome: 'Maria Souza' });

      permissoes = ['VISUALIZAR'];
      await http().get('/arquivos/responsaveis').set('Authorization', tokenViewer()).expect(403);
    });

    it('should list every active user as responsável to an ADMIN', async () => {
      const { body } = await http()
        .get('/arquivos/responsaveis')
        .set('Authorization', tokenAdmin())
        .expect(200);

      expect(body.data.map((r: { id: string }) => r.id).sort()).toEqual(
        [ADMIN_ID, MARIA_ID, VIEWER_ID, OUTRO_DEPT_ID].sort(),
      );
    });

    it('should refuse a responsável outside the departments of a non-privileged manager', async () => {
      await http()
        .post('/arquivos')
        .set('Authorization', tokenViewer())
        .send({ nome: 'Contratos', departamentoId: DEPT_A, responsavelId: OUTRO_DEPT_ID })
        .expect(400);
      const meu = arquivo({ departamentoId: DEPT_A });
      await http()
        .patch(`/arquivos/${meu.id}`)
        .set('Authorization', tokenViewer())
        .send({ responsavelId: OUTRO_DEPT_ID })
        .expect(400);
      expect(arquivos.rows.get(meu.id)?.responsavelId).toBeNull();

      const { body } = await http()
        .post('/arquivos')
        .set('Authorization', tokenViewer())
        .send({ nome: 'Contratos', departamentoId: DEPT_A, responsavelId: MARIA_ID })
        .expect(201);
      expect(body.data.responsavel).toEqual({ id: MARIA_ID, nome: 'Maria Souza' });
    });

    it('should let an ADMIN pick any active responsável', async () => {
      await http()
        .post('/arquivos')
        .set('Authorization', tokenAdmin())
        .send({ nome: 'Contratos', departamentoId: DEPT_A, responsavelId: OUTRO_DEPT_ID })
        .expect(201);
    });
  });

  describe('o que está guardado num local', () => {
    it('should list the Arquivos stored in the local and in all its sublocais, of every departamento', async () => {
      const sede = await local('PREDIO', 'Sede');
      const sala = await local('SALA', 'Sala 1', sede);
      const caixa = await local('CAIXA', 'Caixa 1', sala);
      const anexo = await local('PREDIO', 'Anexo');
      const naSala = arquivo({ enderecamentoId: sala });
      const naCaixa = arquivo({ enderecamentoId: caixa, departamentoId: DEPT_B });
      arquivo({ enderecamentoId: anexo });
      arquivo();

      const { body } = await http()
        .get(`/arquivos/no-local/${sede}?limit=100`)
        .set('Authorization', tokenAdmin())
        .expect(200);

      expect(body.data.data.map((a: { id: string }) => a.id).sort()).toEqual([naSala.id, naCaixa.id].sort());

      const daCaixa = await http()
        .get(`/arquivos/no-local/${caixa}`)
        .set('Authorization', tokenAdmin())
        .expect(200);
      expect(daCaixa.body.data.data.map((a: { id: string }) => a.id)).toEqual([naCaixa.id]);
    });

    it('should not show Arquivos of departments outside the user scope', async () => {
      const sala = await local('SALA', 'Sala 1');
      const meu = arquivo({ enderecamentoId: sala, departamentoId: DEPT_A });
      arquivo({ enderecamentoId: sala, departamentoId: DEPT_B });

      const { body } = await http()
        .get(`/arquivos/no-local/${sala}`)
        .set('Authorization', tokenViewer())
        .expect(200);

      expect(body.data.data.map((a: { id: string }) => a.id)).toEqual([meu.id]);
    });

    it('should give general totals for the same filters and scope, refusing page and invalid filters', async () => {
      const sala = await local('SALA', 'Sala 1');
      arquivo({ enderecamentoId: sala });
      arquivo({ enderecamentoId: sala, status: ARQUIVO_STATUS.ENCERRADO, nivelAcesso: NIVEL_ACESSO.SIGILOSO });
      arquivo({ enderecamentoId: sala, nivelAcesso: NIVEL_ACESSO.PUBLICO });
      arquivo({ enderecamentoId: sala, departamentoId: DEPT_B });
      arquivo();
      const totais = (query: string) =>
        http().get(`/arquivos/indicadores?departamentoId=${DEPT_A}&enderecamentoId=${sala}${query}`).set('Authorization', tokenViewer());

      expect((await totais('').expect(200)).body.data).toEqual({
        total: 3, abertos: 2, encerrados: 1, confidenciais: 2,
      });
      expect((await totais('&status=ENCERRADO&nivelAcesso=RESTRITO,SIGILOSO').expect(200)).body.data).toEqual({
        total: 2, abertos: 1, encerrados: 1, confidenciais: 1,
      });
      await totais('&page=2').expect(400);
      await totais('&nivelAcesso=SECRETO').expect(400);
    });

    it('should answer 404 for an unknown local', async () => {
      await http()
        .get(`/arquivos/no-local/${INEXISTENTE}`)
        .set('Authorization', tokenAdmin())
        .expect(404);
    });

    it('should be the same filter in the list of a departamento', async () => {
      const sala = await local('SALA', 'Sala 1');
      const meu = arquivo({ enderecamentoId: sala });
      arquivo({ enderecamentoId: sala, departamentoId: DEPT_B });
      arquivo();

      const { body } = await http()
        .get(`/arquivos?departamentoId=${DEPT_A}&enderecamentoId=${sala}`)
        .set('Authorization', tokenAdmin())
        .expect(200);

      expect(body.data.data.map((a: { id: string }) => a.id)).toEqual([meu.id]);
    });

    it('should be for who manages the Endereçamento', async () => {
      const sala = await local('SALA', 'Sala 1');
      const maria = `Bearer ${jwtService.sign({ sub: MARIA_ID, email: 'maria@ged.local' })}`;

      await http().get(`/arquivos/no-local/${sala}`).set('Authorization', maria).expect(403);
    });
  });

  describe('escopo de departamento na escrita', () => {
    it('should answer 404 and keep the Arquivo when a manager outside its department edits it', async () => {
      const alheio = arquivo({ departamentoId: DEPT_B, nome: 'Original' });

      await http()
        .patch(`/arquivos/${alheio.id}`)
        .set('Authorization', tokenViewer())
        .send({ nome: 'Alterado' })
        .expect(404);

      expect(arquivos.rows.get(alheio.id)?.nome).toBe('Original');
    });

    it('should answer 404 and keep the Arquivo when a manager outside its department deletes it', async () => {
      const alheio = arquivo({ departamentoId: DEPT_B });

      await http().delete(`/arquivos/${alheio.id}`).set('Authorization', tokenViewer()).expect(404);

      expect(arquivos.rows.has(alheio.id)).toBe(true);
    });

    it('should let a manager of the department edit and delete its Arquivo', async () => {
      const meu = arquivo({ departamentoId: DEPT_A });

      await http()
        .patch(`/arquivos/${meu.id}`)
        .set('Authorization', tokenViewer())
        .send({ nome: 'Alterado' })
        .expect(200);
      await http().delete(`/arquivos/${meu.id}`).set('Authorization', tokenViewer()).expect(204);

      expect(arquivos.rows.has(meu.id)).toBe(false);
    });
  });
});
