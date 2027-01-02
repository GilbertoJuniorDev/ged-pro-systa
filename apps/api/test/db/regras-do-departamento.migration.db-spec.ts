import type { DataSource } from 'typeorm';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Regras do departamento (spec #79, ticket #92), contra Postgres real e em bancos próprios: o banco deixa de
// apagar o que está ligado a um departamento, e o departamento ganha um Responsável.

const MIGRATION = 'RegrasDoDepartamento1782951092000';
/** A seguinte: parar antes dela deixa a deste teste por último, para o revert. */
const SEGUINTE = 'SessaoDoRefreshToken1782951093000';
const VINCULOS = ['arquivo_departments', 'classe_departments', 'document_access_departments', 'user_departments'];

/** O que o banco faz com cada vínculo de um departamento quando ele é removido. */
async function regras(dataSource: DataSource): Promise<Record<string, string>> {
  const linhas = await dataSource.query<{ tabela: string; regra: string }[]>(`
    SELECT conrelid::regclass::text AS tabela, pg_get_constraintdef(oid) AS regra
    FROM pg_constraint WHERE contype = 'f' AND confrelid = 'departments'::regclass
  `);
  return Object.fromEntries(linhas.map(({ tabela, regra }) => [tabela, regra.replace(/^.*ON DELETE /, '')]));
}

const todas = (regra: string): Record<string, string> => ({
  ...Object.fromEntries(VINCULOS.map((tabela) => [tabela, regra])),
  arquivos: 'RESTRICT',
  documents: 'RESTRICT',
  dossies: 'RESTRICT',
});

/** Com todas as migrations: as tabelas que vieram depois também não deixam remover o departamento. */
const EM_TODAS = { ...todas('RESTRICT'), atos: 'RESTRICT', listagens_eliminacao: 'RESTRICT' };

async function inserir(dataSource: DataSource, sql: string, parametros: unknown[] = []): Promise<string> {
  const [{ id }] = await dataSource.query<{ id: string }[]>(`${sql} RETURNING "id"`, parametros);
  return id;
}

describe('Migration das regras do departamento (Postgres)', () => {
  let banco: EmptyDatabase;

  afterEach(async () => {
    await banco.destroy();
  });

  it('should leave no cascade on a new installation', async () => {
    banco = await createEmptyDatabase('regras_vazio');

    await banco.migrar();

    expect(await regras(banco.dataSource)).toEqual(EM_TODAS);
  });

  it('should keep the data, protect it from the removal and give everything back on revert', async () => {
    banco = await createEmptyDatabase('regras_dados');
    const { dataSource } = banco;
    await banco.migrar(MIGRATION);
    const departamento = await inserir(dataSource, `INSERT INTO departments (nome, sigla) VALUES ('Fin', 'FIN')`);
    const classe = await inserir(dataSource, `INSERT INTO classes (codigo, nome) VALUES ('900', 'Restrita')`);
    await dataSource.query(`INSERT INTO classe_departments (classe_id, departamento_id) VALUES ($1, $2)`, [
      classe,
      departamento,
    ]);
    const restrita = () => dataSource.query('SELECT departamento_id FROM classe_departments WHERE classe_id = $1', [classe]);

    await banco.migrar(SEGUINTE);

    await expect(dataSource.query('DELETE FROM departments WHERE id = $1', [departamento])).rejects.toMatchObject({
      code: '23503',
    });
    expect(await restrita()).toEqual([{ departamento_id: departamento }]);
    expect(await dataSource.query('SELECT sigla, responsavel_id FROM departments WHERE id = $1', [departamento])).toEqual([
      { sigla: 'FIN', responsavel_id: null },
    ]);

    const pessoa = await inserir(
      dataSource,
      `INSERT INTO users (name, email, password_hash) VALUES ('R', 'r@teste.local', 'x')`,
    );
    await dataSource.query('UPDATE departments SET responsavel_id = $1 WHERE id = $2', [pessoa, departamento]);
    await dataSource.query('DELETE FROM users WHERE id = $1', [pessoa]);
    expect(await dataSource.query('SELECT responsavel_id FROM departments WHERE id = $1', [departamento])).toEqual([
      { responsavel_id: null },
    ]);

    await dataSource.undoLastMigration();

    expect(await regras(dataSource)).toEqual(todas('CASCADE'));
    expect(await restrita()).toEqual([{ departamento_id: departamento }]);
    await banco.migrar();
    expect(await regras(dataSource)).toEqual(EM_TODAS);
  });
});
