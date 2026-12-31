import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { PhysicalPerson } from '@ged/database';
import { PhysicalPersonRepository } from '@/modules/physical-person/physical-person.repository';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// CPF opcional e retirada de data de nascimento e sexo (spec #79, ticket #81), contra Postgres real
// e em bancos próprios. A retirada não tem volta: o resto de cada pessoa precisa sair intacto.

const MIGRATION = 'CpfOpcional1782951081000';
// Estes testes leem e gravam o papel, que esta migration tira.
const SAIDA_DO_PAPEL = 'RemoverModeloAntigo1782951096000';

interface Pessoa {
  readonly id: string;
  readonly user_id: string;
  readonly nome: string;
  readonly sobrenome: string;
  readonly cpf: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

const pessoas = (dataSource: DataSource): Promise<Pessoa[]> =>
  dataSource.query(`SELECT * FROM "physical_persons" ORDER BY "nome", "id"`);

async function usuario(dataSource: DataSource): Promise<string> {
  const id = randomUUID();
  await dataSource.query(
    `INSERT INTO "users" ("id", "name", "email", "password_hash", "role") VALUES ($1, 'Pessoa', $2, 'x', 'VIEWER')`,
    [id, `${id}@teste.local`],
  );
  return id;
}

async function restosDoSchema(dataSource: DataSource): Promise<unknown[]> {
  return dataSource.query(`
    SELECT "column_name"::text AS "nome" FROM "information_schema"."columns"
    WHERE "table_name" = 'physical_persons' AND "column_name" IN ('data_nascimento', 'sexo')
    UNION ALL
    SELECT "typname"::text FROM "pg_type" WHERE "typname" LIKE '%sexo%'
  `);
}

describe('CpfOpcional em uma instalação nova', () => {
  let banco: EmptyDatabase;
  let repositorio: PhysicalPersonRepository;

  const cadastrar = async (nome: string, cpf: string | null): Promise<PhysicalPerson> =>
    repositorio.create({ userId: await usuario(banco.dataSource), nome, sobrenome: 'Nova', cpf });

  beforeAll(async () => {
    banco = await createEmptyDatabase('cpf_novo');
    await banco.migrar(SAIDA_DO_PAPEL);
    repositorio = new PhysicalPersonRepository(banco.dataSource.getRepository(PhysicalPerson));
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  it('should accept several people without CPF and refuse a repeated one', async () => {
    await cadastrar('Ana', null);
    const { id: bia } = await cadastrar('Bia', '39053344705');
    await cadastrar('Caio', '52998224725');
    await repositorio.update(bia, { cpf: null });

    await expect(cadastrar('Davi', '52998224725')).rejects.toThrow('UQ_pessoa_fisicas_cpf');
    expect((await pessoas(banco.dataSource)).map(({ nome, cpf }) => [nome, cpf])).toEqual([
      ['Ana', null],
      ['Bia', null],
      ['Caio', '52998224725'],
    ]);
  });

  it('should have no data de nascimento nor sexo', async () => {
    expect(await restosDoSchema(banco.dataSource)).toEqual([]);
  });
});

describe('CpfOpcional em uma instalação com pessoas', () => {
  const DADOS_ANTIGOS = { nome: 'Ana', dataNascimento: '1990-05-15', sexo: 'F' };
  let banco: EmptyDatabase;
  let antes: Pessoa[];

  async function pessoaAntiga(nome: string, sobrenome: string, cpf: string): Promise<void> {
    await banco.dataSource.query(
      `INSERT INTO "physical_persons"
         ("user_id", "nome", "sobrenome", "cpf", "data_nascimento", "sexo", "created_at", "updated_at")
       VALUES ($1, $2, $3, $4, '1990-05-15', 'F', '2025-01-02 03:04:05', '2025-06-07 08:09:10')`,
      [await usuario(banco.dataSource), nome, sobrenome, cpf],
    );
  }

  beforeAll(async () => {
    banco = await createEmptyDatabase('cpf_pessoas');
    await banco.migrar(MIGRATION);
    await pessoaAntiga('Ana', 'Souza', '52998224725');
    await pessoaAntiga('Antônio José', "d'Ávila", '39053344705');
    // O cadastro antigo só contava os 11 dígitos: um CPF que não confere continua como foi gravado.
    await pessoaAntiga('Bruno', 'Lima', '12345678901');
    await pessoaAntiga('Sem CPF', 'Vazio', '');
    await pessoaAntiga('Sem CPF', 'Com um espaço', ' ');
    await pessoaAntiga('Sem CPF', 'Só espaços', ' '.repeat(11));
    await banco.dataSource.query(
      `INSERT INTO "audit_logs" ("acao", "entidade", "dados_novos") VALUES ('CRIAR_USUARIO', 'User', $1)`,
      [JSON.stringify(DADOS_ANTIGOS)],
    );
    antes = await pessoas(banco.dataSource);
    await banco.migrar(SAIDA_DO_PAPEL);
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  const esperadas = () =>
    antes.map(({ id, user_id, nome, sobrenome, cpf, created_at, updated_at }) => ({
      id, user_id, nome, sobrenome, cpf: nome === 'Sem CPF' ? null : cpf, created_at, updated_at,
    }));

  it('should keep every person and lose only data de nascimento and sexo', async () => {
    expect(antes).toHaveLength(6);
    expect(await pessoas(banco.dataSource)).toEqual(esperadas());
    expect(await restosDoSchema(banco.dataSource)).toEqual([]);
  });

  it('should keep the Auditoria records that mention the removed fields', async () => {
    const [registro] = await banco.dataSource.query<{ dados_novos: unknown }[]>(`SELECT "dados_novos" FROM "audit_logs"`);

    expect(registro.dados_novos).toEqual(DADOS_ANTIGOS);
  });

  it('should keep the people when reverted, and reach the same result when applied again', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await runner.startTransaction();
      await migration.down(runner);
      await migration.up(runner);
      await migration.up(runner);
      await runner.commitTransaction();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }

    expect(await pessoas(banco.dataSource)).toEqual(esperadas());
    expect(await restosDoSchema(banco.dataSource)).toEqual([]);
  });
});
