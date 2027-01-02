import type { DataSource } from 'typeorm';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// O Fundamento do Nível de acesso, contra Postgres real e em bancos próprios.

const MIGRATION = 'FundamentoDoNivelDeAcesso1782951110000';

type Linha = Record<string, unknown>;

const documentos = (dataSource: DataSource): Promise<Linha[]> =>
  dataSource.query('SELECT * FROM "documents" ORDER BY "nome"');

const colunas = (dataSource: DataSource): Promise<Linha[]> =>
  dataSource.query(
    `SELECT "column_name", "data_type", "character_maximum_length", "is_nullable", "column_default"
     FROM "information_schema"."columns"
     WHERE "table_name" = 'documents' AND "column_name" LIKE 'fundamento%' ORDER BY "column_name"`,
  );
const texto = { data_type: 'character varying', is_nullable: 'YES', column_default: null };
const COM = [
  { column_name: 'fundamento', character_maximum_length: 40, ...texto },
  { column_name: 'fundamento_texto', character_maximum_length: 200, ...texto },
];

describe('FundamentoDoNivelDeAcesso em uma instalação nova', () => {
  let banco: EmptyDatabase;
  beforeAll(async () => {
    banco = await createEmptyDatabase('fundamento_nova');
    await banco.migrar();
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should create the two optional columns', async () => {
    expect(await colunas(banco.dataSource)).toEqual(COM);
  });
});

describe('FundamentoDoNivelDeAcesso em uma instalação com Documentos', () => {
  let banco: EmptyDatabase;
  let antes: Linha[];

  beforeAll(async () => {
    banco = await createEmptyDatabase('fundamento_documentos');
    await banco.migrar(MIGRATION);
    await banco.dataSource.query(
      `INSERT INTO "documents"
         ("nome", "arquivo_nome", "arquivo_chave", "arquivo_mime_type", "arquivo_tamanho",
          "numero_protocolo", "data_documento", "fase_desde", "nivel_acesso", "updated_at")
       SELECT nivel, nivel || '.pdf', 'chave/' || nivel, 'application/pdf', 1,
              '2020/00000' || n, '2020-01-01', '2020-01-01', nivel::"documents_nivel_acesso_enum", '2020-01-02 03:04:05'
       FROM unnest(ARRAY['PUBLICO', 'RESTRITO', 'SIGILOSO']) WITH ORDINALITY AS t(nivel, n)`,
    );
    antes = await documentos(banco.dataSource);
    await banco.migrar();
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should leave each document as it was, without a Fundamento', async () => {
    expect(antes).toHaveLength(3);
    expect(await colunas(banco.dataSource)).toEqual(COM);
    expect(await documentos(banco.dataSource)).toEqual(
      antes.map((documento) => ({ ...documento, fundamento: null, fundamento_texto: null })),
    );
  });

  it('should come back to what it was when reverted, and be applied again, also twice', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await migration.down(runner);
      expect(await colunas(banco.dataSource)).toEqual([]);
      expect(await documentos(banco.dataSource)).toEqual(antes);

      await migration.up(runner);
      await banco.dataSource.query(
        `UPDATE "documents" SET "fundamento" = 'OUTRO', "fundamento_texto" = 'Licitação em curso' WHERE "nome" = 'RESTRITO'`,
      );
      const comFundamento = await documentos(banco.dataSource);
      await migration.up(runner);
      expect(await documentos(banco.dataSource)).toEqual(comFundamento);
    } finally {
      await runner.release();
    }
  });
});
