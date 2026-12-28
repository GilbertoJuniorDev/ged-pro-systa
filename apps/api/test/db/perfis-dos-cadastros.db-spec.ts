import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { Department, ROLE, User, UserDepartment, type Role } from '@ged/database';
import { PERFIL_PRONTO } from '@ged/types';
import { UserDepartmentsRepository } from '@/modules/user-departments/user-departments.repository';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { CreateUserWithProfileUseCase } from '@/modules/users/use-cases/create-user-with-profile.use-case';
import { UpdateUserWithDepartmentsUseCase } from '@/modules/users/use-cases/update-user-with-departments.use-case';
import { createTestDataSource } from './test-database';

// Perfis de quem é cadastrado ou editado pela tela por papel, contra Postgres real: o mesmo
// critério da migration. Cada teste roda numa transação revertida.
describe('Perfis dos cadastros por papel (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let criar: CreateUserWithProfileUseCase;
  let editar: UpdateUserWithDepartmentsUseCase;
  let fin: string;
  let rh: string;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });
  afterAll(async () => {
    await dataSource?.destroy();
  });
  beforeEach(async () => {
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);
    // A transação do caso de uso vira um ponto de retorno dentro da do teste.
    const naTransacao = { transaction: manager.transaction.bind(manager) } as unknown as DataSource;
    const vinculos = new UserDepartmentsService(
      new UserDepartmentsRepository(manager.getRepository(UserDepartment)),
    );
    criar = new CreateUserWithProfileUseCase(naTransacao);
    editar = new UpdateUserWithDepartmentsUseCase(naTransacao, vinculos);
    ({ id: fin } = await manager.save(Department, { nome: 'Financeiro de teste', sigla: 'TSTFIN' }));
    ({ id: rh } = await manager.save(Department, { nome: 'RH de teste', sigla: 'TSTRH' }));
  });
  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  async function cadastrar(role: Role, departamentoIds: string[]): Promise<string> {
    const { id } = await criar.execute({
      name: 'Ana Souza',
      email: 'ana@teste.local',
      password: 'Senha-Teste-1',
      role,
      actingUserRole: ROLE.SUPER_ADMIN,
      pessoaFisica: { nome: 'Ana', sobrenome: 'Souza', cpf: '00000000191', dataNascimento: '1990-05-15', sexo: 'F' },
      departamentoIds,
    });
    return id;
  }

  const atualizar = (id: string, role: Role | undefined, departamentoIds?: string[]) =>
    editar.execute({ id, actingUserRole: ROLE.SUPER_ADMIN, data: { name: 'Ana Lima', role }, departamentoIds });

  async function perfisDe(id: string) {
    const { perfilEmpresaId } = await manager.findOneByOrFail(User, { id });
    const vinculos = await manager.findBy(UserDepartment, { usuarioId: id });
    return {
      empresa: perfilEmpresaId,
      departamentos: Object.fromEntries(vinculos.map((v) => [v.departamentoId, v.perfilId])),
    };
  }

  const administrador = { empresa: PERFIL_PRONTO.ADMINISTRADOR, departamentos: {} };
  const consultaEm = (...ids: string[]) => ({
    empresa: null,
    departamentos: Object.fromEntries(ids.map((id) => [id, PERFIL_PRONTO.CONSULTA])),
  });

  it('should give a new common user Consulta in each departamento', async () => {
    expect(await perfisDe(await cadastrar(ROLE.VIEWER, [fin, rh]))).toEqual(consultaEm(fin, rh));
  });

  it('should give a new Admin the perfil Administrador and no departamento', async () => {
    expect(await perfisDe(await cadastrar(ROLE.ADMIN, [fin]))).toEqual(administrador);
  });

  it('should give Consulta in a departamento added later', async () => {
    const id = await cadastrar(ROLE.VIEWER, [fin]);

    await atualizar(id, undefined, [rh]);

    expect(await perfisDe(id)).toEqual(consultaEm(rh));
  });

  it('should exchange Consulta for Administrador when a common user becomes Admin', async () => {
    const id = await cadastrar(ROLE.VIEWER, [fin]);

    await atualizar(id, ROLE.ADMIN);

    expect(await perfisDe(id)).toEqual(administrador);
  });

  it('should exchange Administrador for Consulta when an Admin becomes a common user', async () => {
    const id = await cadastrar(ROLE.ADMIN, []);

    await atualizar(id, ROLE.VIEWER, [fin]);

    expect(await perfisDe(id)).toEqual(consultaEm(fin));
  });

  it('should keep Admin and Super Admin without departamentos when the tela sends them', async () => {
    const id = await cadastrar(ROLE.ADMIN, []);
    const { id: superAdmin } = await manager.save(User, {
      name: 'Systa', email: 'systa@teste.local', passwordHash: 'x', role: ROLE.SUPER_ADMIN,
    });

    await atualizar(id, undefined, [fin]);
    await atualizar(superAdmin, undefined, [fin]);

    expect(await perfisDe(id)).toEqual(administrador);
    expect(await perfisDe(superAdmin)).toEqual({ empresa: null, departamentos: {} });
  });
});
