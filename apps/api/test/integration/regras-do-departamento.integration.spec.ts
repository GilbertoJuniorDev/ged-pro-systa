import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { ExecutionContext } from '@nestjs/common';
import * as request from 'supertest';
import {
  Arquivo,
  ArquivoDepartment,
  Ato,
  ListagemEliminacao,
  ClasseDepartment,
  Department,
  Document,
  DocumentAccessDepartment,
  Dossie,
  Perfil,
  User,
  UserDepartment,
} from '@ged/database';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AcessoModule } from '@/modules/acesso/acesso.module';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DepartmentsController } from '@/modules/departments/departments.controller';
import { DEPARTMENT_REPOSITORY, DepartmentsService } from '@/modules/departments/departments.service';
import { AtualizarDepartamentoUseCase } from '@/modules/departments/use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from '@/modules/departments/use-cases/remover-departamento.use-case';
import { BancoFalso } from '../fakes/banco.fakes';

// O cadastro de departamentos protege o que está em uso (spec #79, ticket #92). Os dados em memória, a
// regra de produção; a remoção e a sigla com pedidos simultâneos se provam em `test/db`.

const ADMIN = '00000000-0000-4000-8000-000000000001';
const FIN = '11111111-0000-4000-8000-000000000001';
const RH = '11111111-0000-4000-8000-000000000002';
const PESSOA = '22222222-0000-4000-8000-000000000001';
const INATIVA = '22222222-0000-4000-8000-000000000002';
const SUPER = '22222222-0000-4000-8000-000000000003';

describe('Regras do departamento (integration)', () => {
  const banco = new BancoFalso();
  const auditoria = jest.fn().mockResolvedValue(undefined);
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        {
          module: class BancoModule {},
          global: true,
          providers: [{ provide: getDataSourceToken(), useValue: banco.dataSource }],
          exports: [getDataSourceToken()],
        },
        AcessoModule,
      ],
      controllers: [DepartmentsController],
      providers: [
        DepartmentsService,
        AtualizarDepartamentoUseCase,
        RemoverDepartamentoUseCase,
        {
          provide: DEPARTMENT_REPOSITORY,
          useValue: {
            findById: (id: string) =>
              banco.manager.findOne(Department, { where: { id }, relations: { responsavel: true } }),
            findByName: (nome: string) => banco.manager.findOne(Department, { where: { nome } }),
            findBySigla: (sigla: string) => banco.manager.findOne(Department, { where: { sigla } }),
            create: (dados: Partial<Department>) => banco.manager.save(Department, { isActive: true, ...dados }),
          },
        },
        { provide: AuditLogsService, useValue: { log: auditoria } },
        { provide: APP_GUARD, useValue: { canActivate: () => true } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = { sub: ADMIN, email: 'a@x', superAdmin: false };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    banco.limpar();
    auditoria.mockClear();
    const perfil = banco.inserir(Perfil, { nome: 'Administrador', escopo: 'EMPRESA', permissoes: ['GERENCIAR_DEPARTAMENTOS'] });
    banco.inserir(User, { id: ADMIN, name: 'Ana', isActive: true, perfilEmpresaId: perfil.id });
    banco.inserir(User, { id: PESSOA, name: 'Bruno', isActive: true, perfilEmpresaId: null });
    banco.inserir(User, { id: INATIVA, name: 'Caio', isActive: false, perfilEmpresaId: null });
    banco.inserir(User, { id: SUPER, name: 'Systa', superAdmin: true, isActive: true, perfilEmpresaId: null });
    for (const [id, nome, sigla] of [[FIN, 'Financeiro', 'FIN'], [RH, 'RH', 'RH']] as const) {
      banco.inserir(Department, { id, nome, sigla, isActive: true, responsavelId: null, descricao: null, icone: null, cor: null });
    }
  });

  const http = () => request(app.getHttpServer());

  /** Tudo o que há no banco, para provar que uma recusa não mudou nada. */
  const retrato = () =>
    JSON.stringify(
      [Department, User, UserDepartment, Arquivo, Dossie, Document, DocumentAccessDepartment, ArquivoDepartment, ClasseDepartment, Ato, ListagemEliminacao].map(
        (entidade) => banco.linhas<object>(entidade),
      ),
    );

  describe('remover', () => {
    const USOS: ReadonlyArray<readonly [string, string, string, () => void]> = [
      ['uma pessoa com perfil', 'PESSOAS', 'pessoas com perfil nele', () => banco.inserir(UserDepartment, { usuarioId: PESSOA, departamentoId: FIN })],
      ['uma pessoa desativada com perfil', 'PESSOAS', 'pessoas com perfil nele', () => banco.inserir(UserDepartment, { usuarioId: INATIVA, departamentoId: FIN })],
      ['um Arquivo', 'ARQUIVOS', 'Arquivos', () => banco.inserir(Arquivo, { departamentoId: FIN })],
      ['um Dossiê', 'DOSSIES', 'Dossiês', () => banco.inserir(Dossie, { departamentoId: FIN })],
      ['um Documento', 'DOCUMENTOS', 'Documentos, inclusive na Lixeira', () => banco.inserir(Document, { departamentoId: FIN, excluidoEm: null })],
      ['um Documento na Lixeira', 'DOCUMENTOS', 'Documentos, inclusive na Lixeira', () => banco.inserir(Document, { departamentoId: FIN, excluidoEm: new Date() })],
      ['um Documento compartilhado', 'COMPARTILHAMENTOS', 'itens compartilhados com ele', () => banco.inserir(DocumentAccessDepartment, { departamentoId: FIN, documentId: 'd' })],
      ['um Arquivo compartilhado', 'COMPARTILHAMENTOS', 'itens compartilhados com ele', () => banco.inserir(ArquivoDepartment, { departamentoId: FIN, arquivoId: 'a' })],
      ['uma Classe restrita a ele', 'CLASSES', 'Classes restritas a ele', () => banco.inserir(ClasseDepartment, { departamentoId: FIN, classeId: 'c' })],
      ['uma Guia de Transferência', 'ATOS', 'Guias, Termos ou Listagens de eliminação', () => banco.inserir(Ato, { departamentoId: FIN })],
      ['uma Listagem de eliminação', 'ATOS', 'Guias, Termos ou Listagens de eliminação', () => banco.inserir(ListagemEliminacao, { departamentoId: FIN })],
    ];

    it.each(USOS)('should refuse it while there is %s, and change nothing', async (_caso, uso, nome, usar) => {
      usar();
      const antes = retrato();

      const { body } = await http().delete(`/departments/${FIN}`).expect(409);

      expect(body.error.message).toBe(`Este departamento está em uso e não pode ser removido. Há: ${nome}.`);
      expect(body.error.details).toEqual({ usos: [uso] });
      expect(retrato()).toBe(antes);
      expect(auditoria).not.toHaveBeenCalled();
    });

    it('should name every kind of use, once, and never which items', async () => {
      for (const [, , , usar] of USOS) usar();

      const { body } = await http().delete(`/departments/${FIN}`).expect(409);

      expect(body.error.details).toEqual({
        usos: ['PESSOAS', 'ARQUIVOS', 'DOSSIES', 'DOCUMENTOS', 'COMPARTILHAMENTOS', 'CLASSES', 'ATOS'],
      });
    });

    it('should remove one that nothing uses, and only it', async () => {
      banco.inserir(Arquivo, { departamentoId: RH });
      banco.inserir(UserDepartment, { usuarioId: PESSOA, departamentoId: RH });

      await http().delete(`/departments/${FIN.toUpperCase()}`).expect(204);

      expect(banco.linhas(Department).map(({ id }) => id)).toEqual([RH]);
      expect(banco.linhas(Arquivo)).toHaveLength(1);
      expect(banco.linhas(UserDepartment)).toHaveLength(1);
      expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ acao: 'DELETAR_DEPARTAMENTO', entidadeId: FIN }));
    });

    it('should answer 404 to one that does not exist', async () => {
      await http().delete('/departments/99999999-0000-4000-8000-000000000001').expect(404);
    });
  });

  describe('sigla', () => {
    const sigla = () => banco.linhas(Department).find((d) => d.id === FIN)?.sigla;

    it('should change while the departamento has no Arquivo', async () => {
      banco.inserir(Arquivo, { departamentoId: RH });
      banco.inserir(Dossie, { departamentoId: FIN });

      await http().patch(`/departments/${FIN}`).send({ sigla: 'fna' }).expect(200);

      expect(sigla()).toBe('FNA');
    });

    it.each(['ABERTO', 'ENCERRADO'] as const)('should not change after an Arquivo, even one %s that the person cannot see', async (status) => {
      banco.inserir(Arquivo, { departamentoId: FIN, status });
      const antes = retrato();

      const { body } = await http().patch(`/departments/${FIN}`).send({ nome: 'Outro', sigla: 'NOVA' }).expect(409);

      expect(body.error.message).toBe('A sigla não muda depois do primeiro Arquivo do departamento');
      expect(retrato()).toBe(antes);
      expect(auditoria).not.toHaveBeenCalled();
    });

    it('should accept the same sigla and the other changes', async () => {
      banco.inserir(Arquivo, { departamentoId: FIN });

      await http().patch(`/departments/${FIN}`).send({ nome: 'Finanças', sigla: ' fin ' }).expect(200);

      expect(banco.linhas(Department).find((d) => d.id === FIN)).toMatchObject({ nome: 'Finanças', sigla: 'FIN' });
    });
  });

  describe('Responsável', () => {
    const responsavel = () => banco.linhas(Department).find((d) => d.id === FIN)?.responsavelId;

    it('should be an active person, optional, in the answer', async () => {
      const { body } = await http().patch(`/departments/${FIN}`).send({ responsavelId: PESSOA }).expect(200);
      expect(body.responsavel).toEqual({ id: PESSOA, nome: 'Bruno', ativo: true });

      const semNinguem = await http().patch(`/departments/${FIN}`).send({ responsavelId: null }).expect(200);
      expect(semNinguem.body.responsavel).toBeNull();
    });

    it('should be accepted when creating', async () => {
      const { body } = await http().post('/departments').send({ nome: 'Compras', sigla: 'COM', responsavelId: PESSOA }).expect(201);

      expect(body.responsavel).toEqual({ id: PESSOA, nome: 'Bruno', ativo: true });
    });

    it.each([
      ['desativada', INATIVA],
      ['que não existe', '99999999-0000-4000-8000-000000000001'],
      ['da Systa', SUPER],
    ])('should refuse a person %s, changing nothing', async (_caso, responsavelId) => {
      const antes = retrato();

      const { body } = await http().patch(`/departments/${FIN}`).send({ nome: 'Outro', responsavelId }).expect(400);
      await http().post('/departments').send({ nome: 'Compras', sigla: 'COM', responsavelId }).expect(400);

      expect(body.error.message).toBe('Responsável não encontrado ou inativo');
      expect(retrato()).toBe(antes);
    });

    it('should keep one deactivated later, saying so, without stopping other changes', async () => {
      const departamento = banco.linhas(Department).find((d) => d.id === FIN);
      if (departamento) departamento.responsavelId = INATIVA;

      const { body } = await http().patch(`/departments/${FIN}`).send({ nome: 'Finanças', responsavelId: INATIVA }).expect(200);

      expect(body.responsavel).toEqual({ id: INATIVA, nome: 'Caio', ativo: false });
      expect(responsavel()).toBe(INATIVA);
    });

    it('should offer the active people, without the Systa one', async () => {
      const { body } = await http().get('/departments/responsaveis').expect(200);

      expect(body).toEqual([
        { id: ADMIN, nome: 'Ana' },
        { id: PESSOA, nome: 'Bruno' },
      ]);
    });
  });

  it('should inactivate and reactivate keeping the perfis', async () => {
    banco.inserir(UserDepartment, { usuarioId: PESSOA, departamentoId: FIN, perfilId: 'p' });
    const antes = JSON.stringify(banco.linhas(UserDepartment));

    await http().patch(`/departments/${FIN}`).send({ isActive: false }).expect(200);
    await http().patch(`/departments/${FIN}`).send({ isActive: true }).expect(200);

    expect(JSON.stringify(banco.linhas(UserDepartment))).toBe(antes);
  });
});
