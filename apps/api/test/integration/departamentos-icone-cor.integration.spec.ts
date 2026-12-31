import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import type { Department } from '@ged/database';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { PermissaoDaEmpresaGuard } from '@/modules/acesso/exige-permissao';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DepartmentsController } from '@/modules/departments/departments.controller';
import { DepartmentsService, DEPARTMENT_REPOSITORY } from '@/modules/departments/departments.service';
import { AtualizarDepartamentoUseCase } from '@/modules/departments/use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from '@/modules/departments/use-cases/remover-departamento.use-case';
import type {
  CreateDepartmentData,
  IDepartmentRepository,
  UpdateDepartmentData,
} from '@/modules/departments/interfaces/department-repository.interface';
import { bancoComPermissoes, contaDoToken } from '../fakes/acesso.fakes';

const definidos = <T extends object>(data: T): Partial<T> =>
  Object.fromEntries(Object.entries(data).filter(([, valor]) => valor !== undefined)) as Partial<T>;

/** Guarda em memória, com os vazios do banco: coluna não informada volta `null`. */
class InMemoryDepartmentRepository implements IDepartmentRepository {
  private itens: Department[] = [];
  contagens = { usuariosCount: 0, documentosCount: 0 };

  findAllComContagens = () =>
    Promise.resolve(this.itens.map((d) => ({ ...d, ...this.contagens, siglaBloqueada: false })));
  findById = (id: string) => Promise.resolve(this.itens.find((d) => d.id === id) ?? null);
  findByName = (nome: string) => Promise.resolve(this.itens.find((d) => d.nome === nome) ?? null);
  findBySigla = (sigla: string) => Promise.resolve(this.itens.find((d) => d.sigla === sigla) ?? null);

  create(data: CreateDepartmentData): Promise<Department> {
    const novo = {
      descricao: null, icone: null, cor: null, isActive: true, responsavelId: null,
      createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'),
      nome: data.nome, sigla: data.sigla, ...definidos(data),
      id: `dept-${this.itens.length + 1}`, usuarioDepartamentos: [],
    } satisfies Department;
    this.itens.push(novo);
    return Promise.resolve(novo);
  }

  async update(id: string, data: UpdateDepartmentData): Promise<Department> {
    this.itens = this.itens.map((d) => (d.id === id ? { ...d, ...definidos(data) } : d));
    return (await this.findById(id)) as Department;
  }

  delete(id: string): Promise<void> {
    this.itens = this.itens.filter((d) => d.id !== id);
    return Promise.resolve();
  }
}

describe('Ícone e cor do departamento (integration)', () => {
  let app: INestApplication;
  let repo: InMemoryDepartmentRepository;
  const auditoria = { log: jest.fn().mockResolvedValue(undefined) };

  const http = () => request(app.getHttpServer());
  const FIN = { nome: 'Financeiro', sigla: 'FIN' };

  beforeEach(async () => {
    auditoria.log.mockClear();
    repo = new InMemoryDepartmentRepository();
    const liberado = { canActivate: () => true };
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [DepartmentsController],
      providers: [
        DepartmentsService,
        { provide: DEPARTMENT_REPOSITORY, useValue: repo },
        { provide: AtualizarDepartamentoUseCase, useValue: { execute: (id: string, data: UpdateDepartmentData) => repo.update(id, data) } },
        { provide: RemoverDepartamentoUseCase, useValue: { execute: (id: string) => repo.delete(id) } },
        { provide: AuditLogsService, useValue: auditoria },
        contaDoToken,
        bancoComPermissoes({}),
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (contexto: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) => {
          contexto.switchToHttp().getRequest().user = { sub: 'admin', email: 'a@ged.local', superAdmin: false };
          return true;
        },
      })
      .overrideGuard(PermissaoDaEmpresaGuard)
      .useValue(liberado)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should save the chosen ícone and cor, and audit them', async () => {
    const { body } = await http().post('/departments').send({ ...FIN, icone: 'calculadora', cor: 'verde' }).expect(201);

    expect(body.data).toMatchObject({ nome: 'Financeiro', icone: 'calculadora', cor: 'verde' });
    expect(auditoria.log).toHaveBeenCalledWith(
      expect.objectContaining({ dadosNovos: expect.objectContaining({ icone: 'calculadora', cor: 'verde' }) }),
    );
  });

  it('should accept a departamento without ícone and cor', async () => {
    const { body } = await http().post('/departments').send(FIN).expect(201);

    expect(body.data).toMatchObject({ icone: null, cor: null });
  });

  it.each([
    ['icone', 'foguete-inexistente'],
    ['icone', ''],
    ['cor', '#ff0000'],
    ['cor', 'VERDE'],
  ])('should refuse %s "%s", outside the closed list, when creating and editing', async (campo, valor) => {
    await http().post('/departments').send({ ...FIN, [campo]: valor }).expect(400);

    const { body } = await http().post('/departments').send(FIN).expect(201);
    await http().patch(`/departments/${body.data.id}`).send({ [campo]: valor }).expect(400);
  });

  it('should go back to neutral with null, and keep what was not sent', async () => {
    const criado = await http().post('/departments').send({ ...FIN, icone: 'calculadora', cor: 'verde' }).expect(201);
    const url = `/departments/${criado.body.data.id}`;

    const semCor = await http().patch(url).send({ cor: null }).expect(200);

    expect(semCor.body.data).toMatchObject({ icone: 'calculadora', cor: null });
  });

  it('should list each departamento with its number of usuários and documentos', async () => {
    await http().post('/departments').send({ ...FIN, icone: 'calculadora', cor: 'verde' }).expect(201);
    repo.contagens = { usuariosCount: 3, documentosCount: 12 };

    const { body } = await http().get('/departments').expect(200);

    expect(body.data).toEqual([
      expect.objectContaining({ sigla: 'FIN', icone: 'calculadora', cor: 'verde', usuariosCount: 3, documentosCount: 12 }),
    ]);
  });
});
