import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Department, Perfil, User, UserDepartment } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ModoUsoGuard } from '@/modules/modo-uso/modo-uso.guard';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ClassesController } from '@/modules/classes/classes.controller';
import { ClassesService, CLASSE_REPOSITORY } from '@/modules/classes/classes.service';
import {
  TemporalidadesService,
  TEMPORALIDADE_REPOSITORY,
} from '@/modules/classes/temporalidades.service';
import {
  InMemoryClasseRepository,
  InMemoryTemporalidadeRepository,
} from '../fakes/classes.fakes';
import { contaDoToken } from '../fakes/acesso.fakes';
import { BancoFalso } from '../fakes/banco.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DEPT_A = '11111111-1111-4111-8111-111111111111';
const DEPT_B = '22222222-2222-4222-8222-222222222222';

describe('ClassesController (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let classes: InMemoryClasseRepository;
  let temporalidades: InMemoryTemporalidadeRepository;
  let modoAtual: 'RED' | 'GED';
  let banco: BancoFalso;
  let perfilDaGestora: Perfil;

  /** `gestora` mantém o plano; `leitora` só tem os departamentos que o teste der. */
  function token(quem: 'gestora' | 'leitora' = 'gestora'): string {
    return `Bearer ${jwtService.sign({ sub: quem, email: 'u@ged.local' })}`;
  }

  function darALeitora(departamentoId: string): void {
    const perfil = banco.inserir(Perfil, { nome: 'Consulta', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR'] });
    banco.inserir(UserDepartment, { usuarioId: 'leitora', departamentoId, perfilId: perfil.id });
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function criarClasse(body: Record<string, unknown>): Promise<{ id: string }> {
    const res = await http().post('/classes').set('Authorization', token()).send(body).expect(201);
    return res.body.data;
  }

  const temporalidadeValida = {
    prazoCorrente: 2,
    prazoIntermediario: 5,
    unidade: 'ANOS',
    eventoInicio: 'ENCERRAMENTO_DOSSIE',
    destinacao: 'ELIMINACAO',
    baseLegal: 'Lei 8.159/91',
    observacao: 'Prazo contado após aprovação das contas',
    vigenteDesde: '2026-02-01',
  };

  async function publicar(classeId: string, campos: Record<string, unknown> = {}): Promise<void> {
    await http()
      .post(`/classes/${classeId}/temporalidades`)
      .set('Authorization', token())
      .send({ ...temporalidadeValida, ...campos })
      .expect(201);
  }

  const inativos: string[] = [];
  beforeEach(async () => {
    inativos.length = 0;
    classes = new InMemoryClasseRepository();
    temporalidades = new InMemoryTemporalidadeRepository();
    modoAtual = 'GED';
    banco = new BancoFalso();
    perfilDaGestora = banco.inserir(Perfil, {
      nome: 'Gestora do plano', escopo: 'EMPRESA', permissoes: ['GERENCIAR_CLASSIFICACAO'],
    });
    banco.inserir(User, { id: 'gestora', isActive: true, perfilEmpresaId: perfilDaGestora.id });
    banco.inserir(User, { id: 'leitora', isActive: true, perfilEmpresaId: null });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ClassesController],
      providers: [
        ClassesService,
        TemporalidadesService,
        { provide: CLASSE_REPOSITORY, useValue: classes },
        { provide: TEMPORALIDADE_REPOSITORY, useValue: temporalidades },
        {
          provide: getRepositoryToken(Department),
          useValue: {
            // DEPT_B pode ser inativado num teste.
            existsBy: jest.fn(({ id }: { id: { value: string[] } }) =>
              Promise.resolve(id.value.some((um) => inativos.includes(um))),
            ),
            count: jest.fn(({ where }: { where: { id: { value: string[] } } }) =>
              Promise.resolve(where.id.value.filter((id) => [DEPT_A, DEPT_B].includes(id)).length),
            ),
          },
        },
        { provide: AuditLogsService, useValue: { log: jest.fn().mockResolvedValue(undefined) } },
        { provide: getDataSourceToken(), useValue: banco.dataSource },
        JwtStrategy,
        contaDoToken,
        Reflector,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
        {
          provide: ModoUsoService,
          useValue: { permite: jest.fn((modos: string[]) => Promise.resolve(modos.includes(modoAtual))) },
        },
        { provide: APP_GUARD, useClass: ModoUsoGuard },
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

  describe('Plano de Classificação (CRUD de Classe)', () => {
    it('should create a root Classe valid for all departments when no restriction is given', async () => {
      await criarClasse({ codigo: '010', nome: 'Administração geral' });

      const { body } = await http().get('/classes').set('Authorization', token()).expect(200);

      expect(body.data).toEqual([
        expect.objectContaining({
          codigo: '010',
          nome: 'Administração geral',
          classeMaeId: null,
          departamentoIds: [],
          folha: true,
          isActive: true,
        }),
      ]);
    });

    it('should mark the mãe as non-leaf when a child Classe is created under it', async () => {
      const mae = await criarClasse({ codigo: '010', nome: 'Administração geral' });
      await criarClasse({ codigo: '010.1', nome: 'Normas e regulamentos', classeMaeId: mae.id });

      const { body } = await http().get('/classes').set('Authorization', token()).expect(200);

      expect(body.data).toEqual([
        expect.objectContaining({ codigo: '010', folha: false }),
        expect.objectContaining({ codigo: '010.1', classeMaeId: mae.id, folha: true }),
      ]);
    });

    it('should reject a child Classe when the mãe does not exist', async () => {
      const { body } = await http()
        .post('/classes')
        .set('Authorization', token())
        .send({ codigo: '010.1', nome: 'Órfã', classeMaeId: '99999999-9999-4999-8999-999999999999' })
        .expect(400);

      expect(body.error.message).toBe('Classe mãe não encontrada');
    });

    it('should reject a Classe when the código is already used in the plano', async () => {
      await criarClasse({ codigo: '010', nome: 'Administração geral' });

      const { body } = await http()
        .post('/classes')
        .set('Authorization', token())
        .send({ codigo: '010', nome: 'Outra' })
        .expect(409);

      expect(body.error.message).toBe('Já existe uma Classe com este código no Plano de Classificação');
    });

    it('should list for a department only the Classes without restriction or restricted to it', async () => {
      await criarClasse({ codigo: '010', nome: 'Geral' });
      await criarClasse({ codigo: '020', nome: 'Pessoal', departamentoIds: [DEPT_A] });
      await criarClasse({ codigo: '030', nome: 'Financeiro', departamentoIds: [DEPT_B] });

      const { body } = await http()
        .get(`/classes?departamentoId=${DEPT_A}`)
        .set('Authorization', token())
        .expect(200);

      expect(body.data.map((c: { codigo: string }) => c.codigo)).toEqual(['010', '020']);
      expect(body.data[1].departamentoIds).toEqual([DEPT_A]);
    });

    it('should reject a restriction to a department that does not exist', async () => {
      const { body } = await http()
        .post('/classes')
        .set('Authorization', token())
        .send({ codigo: '020', nome: 'Pessoal', departamentoIds: ['99999999-9999-4999-8999-999999999999'] })
        .expect(400);

      expect(body.error.message).toBe('Departamento não encontrado');
    });

    it('should return a Classe by id and 404 when it does not exist', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral', departamentoIds: [DEPT_A] });

      const { body } = await http().get(`/classes/${classe.id}`).set('Authorization', token()).expect(200);
      expect(body.data).toEqual(
        expect.objectContaining({ codigo: '010', departamentoIds: [DEPT_A], folha: true }),
      );

      await http()
        .get('/classes/99999999-9999-4999-8999-999999999999')
        .set('Authorization', token())
        .expect(404);
    });

    it('should not restrict a Classe to an inactive departamento, but keep the one it already has', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral', departamentoIds: [DEPT_B] });
      inativos.push(DEPT_B);

      await http()
        .post('/classes')
        .set('Authorization', token())
        .send({ codigo: '020', nome: 'Nova', departamentoIds: [DEPT_B] })
        .expect(400);
      await http()
        .patch(`/classes/${classe.id}`)
        .set('Authorization', token())
        .send({ nome: 'Outra', departamentoIds: [DEPT_A, DEPT_B] })
        .expect(200);
    });

    it('should update nome and replace the department restriction', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral', departamentoIds: [DEPT_A] });

      const { body } = await http()
        .patch(`/classes/${classe.id}`)
        .set('Authorization', token())
        .send({ nome: 'Administração geral', departamentoIds: [] })
        .expect(200);

      expect(body.data).toEqual(
        expect.objectContaining({ codigo: '010', nome: 'Administração geral', departamentoIds: [] }),
      );
    });

    it('should answer 400 when the list of departamentos is null, and keep the restriction', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral', departamentoIds: [DEPT_A] });

      await http()
        .patch(`/classes/${classe.id}`)
        .set('Authorization', token())
        .send({ departamentoIds: null })
        .expect(400);

      const { body } = await http().get(`/classes/${classe.id}`).set('Authorization', token()).expect(200);
      expect(body.data.departamentoIds).toEqual([DEPT_A]);
    });

    it('should reject moving a Classe under one of its descendants', async () => {
      const raiz = await criarClasse({ codigo: '010', nome: 'Geral' });
      const filha = await criarClasse({ codigo: '010.1', nome: 'Filha', classeMaeId: raiz.id });

      const { body } = await http()
        .patch(`/classes/${raiz.id}`)
        .set('Authorization', token())
        .send({ classeMaeId: filha.id })
        .expect(400);

      expect(body.error.message).toBe('Referência circular no Plano de Classificação');
    });

    it('should reject moving a Classe under a Classe that has Temporalidade', async () => {
      const comTemporalidade = await criarClasse({ codigo: '010', nome: 'Geral' });
      await http()
        .post(`/classes/${comTemporalidade.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(201);
      const outra = await criarClasse({ codigo: '020', nome: 'Outra' });

      await http()
        .patch(`/classes/${outra.id}`)
        .set('Authorization', token())
        .send({ classeMaeId: comTemporalidade.id })
        .expect(400);
    });

    it('should reject changing the código to one already in use', async () => {
      await criarClasse({ codigo: '010', nome: 'Geral' });
      const outra = await criarClasse({ codigo: '020', nome: 'Outra' });

      await http()
        .patch(`/classes/${outra.id}`)
        .set('Authorization', token())
        .send({ codigo: '010' })
        .expect(409);
    });

    it('should delete a leaf Classe without Temporalidade', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral' });

      await http().delete(`/classes/${classe.id}`).set('Authorization', token()).expect(204);
      await http().get(`/classes/${classe.id}`).set('Authorization', token()).expect(404);
    });

    it('should refuse deleting a Classe that has children or Temporalidade', async () => {
      const mae = await criarClasse({ codigo: '010', nome: 'Geral' });
      const filha = await criarClasse({ codigo: '010.1', nome: 'Filha', classeMaeId: mae.id });
      await http()
        .post(`/classes/${filha.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(201);

      await http().delete(`/classes/${mae.id}`).set('Authorization', token()).expect(409);
      await http().delete(`/classes/${filha.id}`).set('Authorization', token()).expect(409);
    });
  });

  describe('Temporalidade (regra de folha)', () => {
    it('should publish version 1 of the Temporalidade when the Classe is a leaf', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });

      const { body } = await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(201);

      expect(body.data).toEqual(
        expect.objectContaining({
          classeId: folha.id,
          versao: 1,
          prazoCorrente: 2,
          prazoIntermediario: 5,
          unidade: 'ANOS',
          eventoInicio: 'ENCERRAMENTO_DOSSIE',
          destinacao: 'ELIMINACAO',
          baseLegal: 'Lei 8.159/91',
          observacao: 'Prazo contado após aprovação das contas',
          vigenteDesde: '2026-02-01',
          criadoPor: 'gestora',
        }),
      );
    });

    it('should refuse a Temporalidade when the Classe has children', async () => {
      const mae = await criarClasse({ codigo: '010', nome: 'Geral' });
      await criarClasse({ codigo: '010.1', nome: 'Filha', classeMaeId: mae.id });

      const { body } = await http()
        .post(`/classes/${mae.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(400);

      expect(body.error.message).toBe('Só Classe folha aceita Temporalidade');
    });

    it('should refuse a child Classe under a Classe that already has Temporalidade', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });
      await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(201);

      const { body } = await http()
        .post('/classes')
        .set('Authorization', token())
        .send({ codigo: '010.1', nome: 'Filha', classeMaeId: folha.id })
        .expect(400);

      expect(body.error.message).toBe(
        'A Classe mãe tem Temporalidade; só Classe folha pode ter Temporalidade',
      );
    });

    it('should identify each refusal by a code in the details, besides the message', async () => {
      const NAO_EXISTE = '99999999-9999-4999-8999-999999999999';
      const mae = await criarClasse({ codigo: '010', nome: 'Geral' });
      const filha = await criarClasse({ codigo: '010.1', nome: 'Filha', classeMaeId: mae.id });
      await http()
        .post(`/classes/${filha.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(201);
      const criar = (dados: Record<string, unknown>) =>
        http().post('/classes').set('Authorization', token()).send({ nome: 'Nova', ...dados });
      const remover = (id: string) => http().delete(`/classes/${id}`).set('Authorization', token());
      const mover = (id: string, classeMaeId: string) =>
        http().patch(`/classes/${id}`).set('Authorization', token()).send({ classeMaeId });
      const livre = await criarClasse({ codigo: '020', nome: 'Livre' });
      const filhaDaLivre = await criarClasse({ codigo: '020.1', nome: 'Livre filha', classeMaeId: livre.id });

      const respostas = {
        CODIGO_DUPLICADO: await criar({ codigo: '010' }),
        NAO_ENCONTRADA: await remover(NAO_EXISTE),
        MAE_NAO_ENCONTRADA: await criar({ codigo: '030', classeMaeId: NAO_EXISTE }),
        MAE_COM_TEMPORALIDADE: await criar({ codigo: '030', classeMaeId: filha.id }),
        CICLO: await mover(livre.id, filhaDaLivre.id),
        TEM_FILHAS: await remover(mae.id),
        TEM_TEMPORALIDADE: await remover(filha.id),
      };

      expect(
        Object.values(respostas).map(({ status, body }) => [status, body.error.details]),
      ).toEqual([
        [409, { recusa: 'CODIGO_DUPLICADO' }],
        [404, { recusa: 'NAO_ENCONTRADA' }],
        [400, { recusa: 'MAE_NAO_ENCONTRADA' }],
        [400, { recusa: 'MAE_COM_TEMPORALIDADE' }],
        [400, { recusa: 'CICLO' }],
        [409, { recusa: 'TEM_FILHAS' }],
        [409, { recusa: 'TEM_TEMPORALIDADE' }],
      ]);
    });

    it('should identify by a code that the Classe has Dossiês or Documentos', async () => {
      const classe = await criarClasse({ codigo: '010', nome: 'Geral' });
      jest.spyOn(classes, 'delete').mockRejectedValue({ code: '23503' });

      const { body } = await http()
        .delete(`/classes/${classe.id}`)
        .set('Authorization', token())
        .expect(409);

      expect(body.error).toMatchObject({
        message: 'Não é possível remover: existem Dossiês ou Documentos nesta Classe',
        details: { recusa: 'EM_USO' },
      });
    });

    it('should return 404 when publishing for a Classe that does not exist', async () => {
      await http()
        .post('/classes/99999999-9999-4999-8999-999999999999/temporalidades')
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(404);
    });

    it('should reject an invalid unidade', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });

      await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token())
        .send({ ...temporalidadeValida, unidade: 'DIAS' })
        .expect(400);
    });
  });

  describe('Temporalidade (versões e histórico)', () => {
    it('should publish a new version without changing previous ones and expose the history', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });
      const url = `/classes/${folha.id}/temporalidades`;
      await http().post(url).set('Authorization', token()).send(temporalidadeValida).expect(201);
      const v2 = await http()
        .post(url)
        .set('Authorization', token())
        .send({
          ...temporalidadeValida,
          prazoCorrente: 24,
          unidade: 'MESES',
          destinacao: 'GUARDA_PERMANENTE',
          vigenteDesde: '2026-06-01',
        })
        .expect(201);

      expect(v2.body.data.versao).toBe(2);

      const { body } = await http().get(url).set('Authorization', token()).expect(200);

      expect(body.data).toEqual([
        expect.objectContaining({ versao: 2, prazoCorrente: 24, unidade: 'MESES', destinacao: 'GUARDA_PERMANENTE', vigenteDesde: '2026-06-01' }),
        expect.objectContaining({ versao: 1, prazoCorrente: 2, unidade: 'ANOS', destinacao: 'ELIMINACAO', vigenteDesde: '2026-02-01' }),
      ]);
    });

    it('should let a user without the manage permission read the history', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });

      await http()
        .get(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token('leitora'))
        .expect(200);
    });

    it('should return 404 for the history of a Classe that does not exist', async () => {
      await http()
        .get('/classes/99999999-9999-4999-8999-999999999999/temporalidades')
        .set('Authorization', token())
        .expect(404);
    });
  });

  describe('Temporalidades vigentes (Tabela de Temporalidade)', () => {
    it('should return only the latest version of each Classe', async () => {
      const a = await criarClasse({ codigo: '010', nome: 'Geral' });
      const b = await criarClasse({ codigo: '020', nome: 'Pessoal' });
      await criarClasse({ codigo: '030', nome: 'Sem prazos' });
      await publicar(a.id, { baseLegal: 'Primeira' });
      await publicar(a.id, { baseLegal: 'Segunda' });
      await publicar(b.id);

      const { body } = await http()
        .get('/classes/temporalidades-vigentes')
        .set('Authorization', token())
        .expect(200);

      expect(body.data).toHaveLength(2);
      expect(body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ classeId: a.id, versao: 2, baseLegal: 'Segunda' }),
          expect.objectContaining({ classeId: b.id, versao: 1 }),
        ]),
      );
    });

    it('should leave out the Classes the user cannot see', async () => {
      const deA = await criarClasse({ codigo: '020', nome: 'Pessoal', departamentoIds: [DEPT_A] });
      const deB = await criarClasse({ codigo: '030', nome: 'Financeiro', departamentoIds: [DEPT_B] });
      await publicar(deA.id);
      await publicar(deB.id);
      darALeitora(DEPT_A);

      const { body } = await http()
        .get('/classes/temporalidades-vigentes')
        .set('Authorization', token('leitora'))
        .expect(200);

      expect(body.data.map((t: { classeId: string }) => t.classeId)).toEqual([deA.id]);
    });

    it('should be refused in RED mode', async () => {
      modoAtual = 'RED';
      await http()
        .get('/classes/temporalidades-vigentes')
        .set('Authorization', token())
        .expect(403);
    });
  });

  describe('Temporalidade (data e base legal)', () => {
    afterEach(() => jest.useRealTimers());

    it('should start today in São Paulo when no date is given', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });
      const autorizacao = token();
      // 22:30 de 15/06 em São Paulo: em UTC já é dia 16.
      jest.useFakeTimers({ now: new Date('2026-06-16T01:30:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] });

      const { body } = await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', autorizacao)
        .send({ ...temporalidadeValida, vigenteDesde: undefined })
        .expect(201);

      expect(body.data.vigenteDesde).toBe('2026-06-15');
    });

    it.each([undefined, null, '', '   '])(
      'should refuse Eliminação when the base legal is %p',
      async (baseLegal) => {
        const folha = await criarClasse({ codigo: '010', nome: 'Geral' });

        const { body } = await http()
          .post(`/classes/${folha.id}/temporalidades`)
          .set('Authorization', token())
          .send({ ...temporalidadeValida, baseLegal })
          .expect(400);

        expect(body.error.message).toBe('Informe a base legal: ela é obrigatória na Eliminação');
      },
    );

    it('should accept Guarda permanente without base legal', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });
      await publicar(folha.id, { destinacao: 'GUARDA_PERMANENTE', baseLegal: null });
    });
  });

  describe('Escopo por departamento', () => {
    async function planoComRestricoes(): Promise<{ deA: { id: string }; deB: { id: string } }> {
      await criarClasse({ codigo: '010', nome: 'Geral' });
      const deA = await criarClasse({ codigo: '020', nome: 'Pessoal', departamentoIds: [DEPT_A] });
      const deB = await criarClasse({ codigo: '030', nome: 'Financeiro', departamentoIds: [DEPT_B] });
      return { deA, deB };
    }

    it('should list for a non-privileged user only unrestricted Classes and those of their departments', async () => {
      await planoComRestricoes();
      darALeitora(DEPT_A);

      const { body } = await http().get('/classes').set('Authorization', token('leitora')).expect(200);

      expect(body.data.map((c: { codigo: string }) => c.codigo)).toEqual(['010', '020']);
    });

    it('should list only unrestricted Classes for a user without departments', async () => {
      await planoComRestricoes();

      const { body } = await http().get('/classes').set('Authorization', token('leitora')).expect(200);

      expect(body.data.map((c: { codigo: string }) => c.codigo)).toEqual(['010']);
    });

    it.each(['GERENCIAR_CLASSIFICACAO', 'ACESSAR_TODOS_DEPARTAMENTOS'] as const)(
      'should let a person with %s see every Classe, without any departamento',
      async (permissao) => {
        const { deB } = await planoComRestricoes();
        perfilDaGestora.permissoes = [permissao];

        const { body } = await http().get('/classes').set('Authorization', token()).expect(200);

        expect(body.data).toHaveLength(3);
        await http().get(`/classes/${deB.id}`).set('Authorization', token()).expect(200);
      },
    );

    it('should reject filtering by a department outside the user scope', async () => {
      await planoComRestricoes();
      darALeitora(DEPT_A);

      await http()
        .get(`/classes?departamentoId=${DEPT_B}`)
        .set('Authorization', token('leitora'))
        .expect(403);
    });

    it('should return 404 for a restricted Classe and its Temporalidades outside the user scope', async () => {
      const { deA, deB } = await planoComRestricoes();
      darALeitora(DEPT_A);

      await http().get(`/classes/${deB.id}`).set('Authorization', token('leitora')).expect(404);
      await http()
        .get(`/classes/${deB.id}/temporalidades`)
        .set('Authorization', token('leitora'))
        .expect(404);
      await http().get(`/classes/${deA.id}`).set('Authorization', token('leitora')).expect(200);
      await http()
        .get(`/classes/${deA.id}/temporalidades`)
        .set('Authorization', token('leitora'))
        .expect(200);
    });
  });

  describe('Modo de uso', () => {
    it('should refuse Temporalidade routes in RED mode', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });
      modoAtual = 'RED';

      await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token())
        .send(temporalidadeValida)
        .expect(403);
      await http()
        .get(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token())
        .expect(403);
    });

    it('should keep the Classe CRUD available in RED mode as optional categories', async () => {
      modoAtual = 'RED';

      await criarClasse({ codigo: '010', nome: 'Geral' });
      await http().get('/classes').set('Authorization', token()).expect(200);
    });
  });

  describe('Permissões', () => {
    it('should forbid publishing a Temporalidade without GERENCIAR_CLASSIFICACAO', async () => {
      const folha = await criarClasse({ codigo: '010', nome: 'Geral' });

      await http()
        .post(`/classes/${folha.id}/temporalidades`)
        .set('Authorization', token('leitora'))
        .send(temporalidadeValida)
        .expect(403);
    });

    it('should forbid creating a Classe without GERENCIAR_CLASSIFICACAO', async () => {
      await http()
        .post('/classes')
        .set('Authorization', token('leitora'))
        .send({ codigo: '010', nome: 'Geral' })
        .expect(403);
    });
  });
});
