import type { DataSource } from 'typeorm';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// O Nível de acesso na Auditoria (spec #79, ticket #95), contra Postgres real e em bancos próprios.

const MIGRATION = 'NivelAcessoNaAuditoria1782951095000';

type Linha = Record<string, unknown>;

const registros = (dataSource: DataSource): Promise<Linha[]> =>
  dataSource.query('SELECT * FROM "audit_logs" ORDER BY "acao"');

/** A coluna e o índice, como estão no banco. */
const estrutura = async (dataSource: DataSource): Promise<unknown[]> => [
  await dataSource.query(
    `SELECT "data_type", "character_maximum_length", "is_nullable" FROM "information_schema"."columns"
     WHERE "table_name" = 'audit_logs' AND "column_name" = 'nivel_acesso'`,
  ),
  await dataSource.query(`SELECT "indexname" FROM "pg_indexes" WHERE "indexname" = 'IDX_audit_logs_entidade_id'`),
];
const COM = [
  [{ data_type: 'character varying', character_maximum_length: 20, is_nullable: 'YES' }],
  [{ indexname: 'IDX_audit_logs_entidade_id' }],
];
const SEM = [[], []];

describe('NivelAcessoNaAuditoria em uma instalação nova', () => {
  let banco: EmptyDatabase;
  beforeAll(async () => {
    banco = await createEmptyDatabase('auditoria_nova');
    await banco.migrar();
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should create the column and the index', async () => {
    expect(await estrutura(banco.dataSource)).toEqual(COM);
    expect(await registros(banco.dataSource)).toEqual([]);
  });
});

describe('NivelAcessoNaAuditoria em uma instalação com registros', () => {
  let banco: EmptyDatabase;
  let antes: Linha[];

  beforeAll(async () => {
    banco = await createEmptyDatabase('auditoria_registros');
    await banco.migrar(MIGRATION);
    await banco.dataSource.query(
      `INSERT INTO "audit_logs" ("acao", "entidade", "entidade_id", "dados_anteriores", "dados_novos") VALUES
       ('ATUALIZAR_DOCUMENTO', 'Document', 'ABC', '{"confidencialidade":"CONFIDENCIAL"}', '{"nivelAcesso":"SIGILOSO"}'),
       ('LOGIN', 'User', NULL, NULL, NULL),
       ('PURGAR_DOCUMENTO', 'Document', gen_random_uuid()::text, '{"nome":"Contrato"}', NULL)`,
    );
    antes = await registros(banco.dataSource);
    await banco.migrar();
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should leave what was recorded as it was, with no level', async () => {
    expect(antes).toHaveLength(3);
    expect(await estrutura(banco.dataSource)).toEqual(COM);
    expect(await registros(banco.dataSource)).toEqual(antes.map((registro) => ({ ...registro, nivel_acesso: null })));
  });

  it('should come back to what it was when reverted, and be applied again, also twice', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await migration.down(runner);
      expect(await estrutura(banco.dataSource)).toEqual(SEM);
      expect(await registros(banco.dataSource)).toEqual(antes);

      await migration.up(runner);
      await banco.dataSource.query(`UPDATE "audit_logs" SET "nivel_acesso" = 'SIGILOSO' WHERE "acao" = 'PURGAR_DOCUMENTO'`);
      const comNivel = await registros(banco.dataSource);
      await migration.up(runner);
      expect(await registros(banco.dataSource)).toEqual(comNivel);
      expect(await estrutura(banco.dataSource)).toEqual(COM);
    } finally {
      await runner.release();
    }
  });
});
