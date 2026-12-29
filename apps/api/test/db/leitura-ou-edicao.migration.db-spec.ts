import type { DataSource } from 'typeorm';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// O tipo do acesso de cada departamento adicional (spec #79, ticket #90), contra Postgres real e em bancos
// próprios: os acessos que já existem continuam a permitir o que permitiam.

const MIGRATION = 'LeituraOuEdicao1782951090000';
const TABELAS = ['arquivo_departments', 'document_access_departments'] as const;
type Tabela = (typeof TABELAS)[number];

interface Item {
  readonly id: string;
  readonly departamentos: readonly string[];
}

async function inserir(dataSource: DataSource, tabela: string, dados: Record<string, unknown>): Promise<string> {
  const colunas = Object.keys(dados);
  const [{ id }] = await dataSource.query<{ id: string }[]>(
    `INSERT INTO "${tabela}" (${colunas.map((c) => `"${c}"`).join(', ')})
     VALUES (${colunas.map((_c, i) => `$${i + 1}`).join(', ')}) RETURNING "id"`,
    Object.values(dados),
  );
  return id;
}

/** Um Arquivo e um Documento de um departamento, com outros dois com que se pode compartilhar. */
async function semear(dataSource: DataSource): Promise<Readonly<Record<Tabela, Item>>> {
  const [dono, ...departamentos] = await Promise.all(
    ['Dono', 'RH', 'Compras'].map((nome) =>
      inserir(dataSource, 'departments', { nome: `Migração ${nome}`, sigla: `M${nome.slice(0, 2).toUpperCase()}` }),
    ),
  );
  const arquivo = await inserir(dataSource, 'arquivos', {
    codigo: 'MDO-2026-001', ano: 2026, sequencia: 1, nome: 'Caixa', departamento_id: dono,
  });
  const documento = await inserir(dataSource, 'documents', {
    nome: 'Contrato', departamento_id: dono, arquivo_nome: 'c.pdf', arquivo_chave: 'c.pdf',
    arquivo_mime_type: 'application/pdf', arquivo_tamanho: 1, numero_protocolo: '2026/000001',
    data_documento: '2026-01-01',
  });
  return {
    arquivo_departments: { id: arquivo, departamentos },
    document_access_departments: { id: documento, departamentos },
  };
}

const compartilhar = (dataSource: DataSource, tabela: Tabela, item: string, departamento_id?: string, tipo?: string) =>
  inserir(dataSource, tabela, {
    [tabela === 'arquivo_departments' ? 'arquivo_id' : 'document_id']: item,
    departamento_id,
    ...(tipo && { tipo }),
  });

const linhas = (dataSource: DataSource, tabela: Tabela): Promise<Record<string, unknown>[]> =>
  dataSource.query(`SELECT * FROM "${tabela}" ORDER BY "id"`);

describe('LeituraOuEdicao em uma instalação nova', () => {
  let banco: EmptyDatabase;
  let itens: Awaited<ReturnType<typeof semear>>;

  beforeAll(async () => {
    banco = await createEmptyDatabase('tipo_novo');
    await banco.migrar();
    itens = await semear(banco.dataSource);
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  it.each(TABELAS)('should give Leitura when the type is not informed, and accept only the two types: %s', async (tabela) => {
    const { id, departamentos } = itens[tabela];

    await compartilhar(banco.dataSource, tabela, id, departamentos[0]);
    await expect(compartilhar(banco.dataSource, tabela, id, departamentos[1], 'TOTAL')).rejects.toThrow('tipo_de_acesso_enum');
    await compartilhar(banco.dataSource, tabela, id, departamentos[1], 'EDICAO');

    const tipos = (await linhas(banco.dataSource, tabela)).map(({ departamento_id, tipo }) => [departamento_id, tipo]);
    expect(Object.fromEntries(tipos)).toEqual({ [departamentos[0] ?? '']: 'LEITURA', [departamentos[1] ?? '']: 'EDICAO' });
  });
});

describe('LeituraOuEdicao em uma instalação com acessos', () => {
  const EXISTENTES = { arquivo_departments: 'EDICAO', document_access_departments: 'LEITURA' } as const;
  const antes = new Map<Tabela, Record<string, unknown>[]>();
  let banco: EmptyDatabase;

  beforeAll(async () => {
    banco = await createEmptyDatabase('tipo_acessos');
    await banco.migrar(MIGRATION);
    const itens = await semear(banco.dataSource);
    for (const tabela of TABELAS) {
      const { id, departamentos } = itens[tabela];
      for (const departamento of departamentos) await compartilhar(banco.dataSource, tabela, id, departamento);
      antes.set(tabela, await linhas(banco.dataSource, tabela));
    }
    await banco.migrar();
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  const comTipo = (tabela: Tabela) => antes.get(tabela)?.map((linha) => ({ ...linha, tipo: EXISTENTES[tabela] }));

  it.each(TABELAS)('should keep every access of %s, with the type that allows what it allowed', async (tabela) => {
    expect(antes.get(tabela)).toHaveLength(2);
    expect(await linhas(banco.dataSource, tabela)).toEqual(comTipo(tabela));
  });

  it('should keep the accesses when reverted, and a type chosen since when applied twice', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await migration.down(runner);
      for (const tabela of TABELAS) expect(await linhas(banco.dataSource, tabela)).toEqual(antes.get(tabela));
      expect(await runner.query(`SELECT 1 FROM "pg_type" WHERE "typname" = 'tipo_de_acesso_enum'`)).toEqual([]);

      await migration.up(runner);
      for (const tabela of TABELAS) expect(await linhas(banco.dataSource, tabela)).toEqual(comTipo(tabela));

      await runner.query(`UPDATE "arquivo_departments" SET "tipo" = 'LEITURA'`);
      await migration.up(runner);
      expect((await linhas(banco.dataSource, 'arquivo_departments')).map(({ tipo }) => tipo)).toEqual(['LEITURA', 'LEITURA']);
    } finally {
      await runner.release();
    }
  });
});
