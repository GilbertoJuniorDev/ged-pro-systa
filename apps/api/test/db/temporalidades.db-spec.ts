import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { Classe, DESTINACAO_FINAL, EVENTO_INICIO, Temporalidade, UNIDADE_PRAZO, User } from '@ged/database';
import { TemporalidadesRepository } from '@/modules/classes/temporalidades.repository';
import { createTestDataSource } from './test-database';

// Versões da Temporalidade contra Postgres real. Cada teste é revertido.
describe('Versões da Temporalidade (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let repository: TemporalidadesRepository;
  let autor: string;
  let a: string;
  let b: string;
  let semPrazos: string;

  const publicar = (classeId: string, baseLegal: string) =>
    repository.publish({
      classeId,
      prazoCorrente: 1,
      prazoIntermediario: 2,
      unidade: UNIDADE_PRAZO.ANOS,
      eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
      destinacao: DESTINACAO_FINAL.ELIMINACAO,
      baseLegal,
      vigenteDesde: '2026-01-01',
      criadoPor: autor,
    });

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
    repository = new TemporalidadesRepository(manager.getRepository(Temporalidade));
    autor = (
      await manager.save(User, { name: 'Ana Souza', email: 'ana-prazos@teste.local', passwordHash: 'x' })
    ).id;
    const classe = async (codigo: string) =>
      (await manager.save(Classe, { codigo, nome: `Classe ${codigo}` })).id;
    a = await classe('995.1');
    b = await classe('995.2');
    semPrazos = await classe('995.3');
    await publicar(a, 'primeira');
    await publicar(b, 'única');
    await publicar(a, 'segunda');
  });

  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  it('should bring one row per Classe, always the latest version', async () => {
    const vigentes = (await repository.findVigentes()).filter((t) => [a, b, semPrazos].includes(t.classeId));

    expect(new Map(vigentes.map((t) => [t.classeId, [t.versao, t.baseLegal]]))).toEqual(
      new Map([
        [a, [2, 'segunda']],
        [b, [1, 'única']],
      ]),
    );
  });

  it('should bring the history from the newest version, with who published it', async () => {
    const historico = await repository.findByClasse(a);

    expect(historico.map((t) => [t.versao, t.baseLegal, t.publicadaPor])).toEqual([
      [2, 'segunda', 'Ana Souza'],
      [1, 'primeira', 'Ana Souza'],
    ]);
  });

  it('should keep the version when the user who published it is removed', async () => {
    await manager.delete(User, autor);

    const [ultima] = await repository.findByClasse(a);
    expect(ultima).toMatchObject({ versao: 2, criadoPor: null, publicadaPor: null });
  });
});
