import type { DataSource, EntityManager, MigrationInterface, QueryRunner } from 'typeorm';
import { Department, Document, NIVEL_ACESSO, ORIGEM_DOCUMENTO, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, PERMISSOES_DO_DEPARTAMENTO, type JwtPayload } from '@ged/types';
import type { Acesso } from '@/modules/acesso/acesso';
import { DepartmentsRepository } from '@/modules/departments/departments.repository';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { createTestDataSource } from './test-database';

const TOKEN: JwtPayload = { sub: crypto.randomUUID(), email: 'x@teste.local', role: 'VIEWER' };
const ADMINISTRADOR = acessoDoToken({ ...TOKEN, role: 'ADMIN' });

// Contagens da lista de Departamentos e colunas de ícone e cor, contra Postgres real. Cada
// teste roda numa transação revertida.
describe('Departamentos (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let sequencia = 0;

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
  });
  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  const departamento = (nome: string, sigla: string) => manager.save(Department, { nome, sigla });

  async function documento(departamentoId: string | null, campos: Partial<Document> = {}): Promise<void> {
    sequencia += 1;
    await manager.save(Document, {
      nome: `Documento ${sequencia}`,
      origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      dataDocumento: new Date(),
      faseDesde: new Date(),
      numeroProtocolo: `2098/${String(sequencia).padStart(6, '0')}`,
      arquivoNome: 'teste.pdf',
      arquivoChave: `documentos/teste-${sequencia}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 10,
      departamentoId,
      ...campos,
    });
  }

  async function vincular(email: string, ...departamentos: readonly Department[]): Promise<void> {
    const { id } = await manager.save(User, { name: email, email, passwordHash: 'x' });
    for (const { id: departamentoId } of departamentos) {
      await manager.save(UserDepartment, {
        usuarioId: id,
        departamentoId,
        perfilId: PERFIL_PRONTO.CONSULTA,
      });
    }
  }

  it('should count the usuários linked and the documentos the person sees, without multiplying them', async () => {
    const fin = await departamento('Financeiro de teste', 'TSTFIN');
    const rh = await departamento('RH de teste', 'TSTRH');
    const vazio = await departamento('Vazio de teste', 'TSTVAZ');
    await vincular('a@teste.local', fin, rh);
    await vincular('b@teste.local', fin);
    await documento(fin.id);
    await documento(fin.id);
    await documento(fin.id, { nivelAcesso: NIVEL_ACESSO.SIGILOSO });
    await documento(fin.id, { excluidoEm: new Date(), motivoExclusao: 'Teste' });
    await documento(rh.id);
    await documento(null);

    const contagens = async (acesso: Acesso): Promise<Record<string, number[]>> => {
      const lista = await new DepartmentsRepository(manager.getRepository(Department)).findAllComContagens(acesso);
      return Object.fromEntries(
        lista.map(({ id, usuariosCount, documentosCount }) => [id, [usuariosCount, documentosCount]]),
      );
    };
    // Sem o Sigiloso, que ninguém liberou para o administrador.
    expect(await contagens(ADMINISTRADOR)).toMatchObject({ [fin.id]: [2, 2], [rh.id]: [1, 1], [vazio.id]: [0, 0] });
    const deSigilosos = { ...acessoDoToken(TOKEN, [fin.id], PERMISSOES_DO_DEPARTAMENTO), empresa: ADMINISTRADOR.empresa };
    expect(await contagens(deSigilosos)).toMatchObject({ [fin.id]: [2, 3], [rh.id]: [1, 1] });

    // O número é o total da lista de Documentos que a mesma pessoa abre no departamento.
    const documentos = new DocumentsRepository(manager.getRepository(Document));
    const filtro = { departamentoId: fin.id, page: 1, limit: 1 };
    expect((await documentos.findAll({ ...filtro, acesso: ADMINISTRADOR })).total).toBe(2);
    expect((await documentos.findAll({ ...filtro, acesso: deSigilosos })).total).toBe(3);
  });

  it('should add the columns empty, and run again without effect', async () => {
    const migration = dataSource.migrations.find(
      (m): m is MigrationInterface => m.name === 'AddIconeCorToDepartments1782950507000',
    );
    if (!migration) throw new Error('Migration não carregada.');
    const { id } = await departamento('Jurídico de teste', 'TSTJUR');

    await migration.down(queryRunner);
    await migration.up(queryRunner);
    expect(await manager.findOneBy(Department, { id })).toMatchObject({ icone: null, cor: null });

    await manager.update(Department, { id }, { icone: 'balanca', cor: 'violeta' });
    await migration.up(queryRunner);
    expect(await manager.findOneBy(Department, { id })).toMatchObject({ icone: 'balanca', cor: 'violeta' });
  });
});
