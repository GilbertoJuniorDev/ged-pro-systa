import { join } from 'path';
import { DataSource } from 'typeorm';
import { runMigrationsWithLock } from '@ged/database';

// Testes `*.db-spec.ts` rodam contra um Postgres real (`pnpm --filter api test:db`), num
// banco próprio — nunca o de desenvolvimento. Criado e migrado na primeira execução.
const DEFAULT_TEST_DATABASE_URL = 'postgresql://ged_user:ged_password@localhost:5432/ged_systa_test';

const DATABASE_SRC = join(__dirname, '../../../../packages/@ged/database/src');

function testDatabaseUrl(): URL {
  const url = new URL(process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL);
  const database = url.pathname.replace(/^\//, '');
  // Trava contra apontar para o banco de dev/prod: os testes escrevem (e revertem) dados.
  if (!database.endsWith('_test')) {
    throw new Error(`TEST_DATABASE_URL deve apontar para um banco "*_test" (recebido "${database}").`);
  }
  return url;
}

/** Executa no banco de administração do mesmo servidor, com o nome do banco de `url`. */
async function comoAdmin(
  url: URL,
  executar: (admin: DataSource, database: string) => Promise<void>,
): Promise<void> {
  const adminUrl = new URL(url.toString());
  adminUrl.pathname = '/postgres';
  const admin = await new DataSource({ type: 'postgres', url: adminUrl.toString() }).initialize();
  try {
    await executar(admin, url.pathname.replace(/^\//, ''));
  } finally {
    await admin.destroy();
  }
}

// Nome já validado (sufixo _test); identificador entre aspas.
const identificador = (database: string): string => `"${database.replace(/"/g, '""')}"`;

function dropDatabase(url: URL): Promise<void> {
  return comoAdmin(url, async (admin, database) => {
    await admin.query(`DROP DATABASE IF EXISTS ${identificador(database)} WITH (FORCE)`);
  });
}

function ensureDatabaseExists(url: URL): Promise<void> {
  return comoAdmin(url, async (admin, database) => {
    const rows: unknown[] = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      database,
    ]);
    if (rows.length === 0) await admin.query(`CREATE DATABASE ${identificador(database)}`);
  });
}

function connect(url: URL): Promise<DataSource> {
  return new DataSource({
    type: 'postgres',
    url: url.toString(),
    entities: [join(DATABASE_SRC, 'entities', '*.entity.ts')],
    migrations: [join(DATABASE_SRC, 'migrations', '[0-9]*-*.ts')],
    synchronize: false,
  }).initialize();
}

// DataSource com todas as entidades e o schema das migrations aplicado.
export async function createTestDataSource(): Promise<DataSource> {
  const url = testDatabaseUrl();
  await ensureDatabaseExists(url);
  const dataSource = await connect(url);
  await runMigrationsWithLock(dataSource);
  return dataSource;
}

export interface EmptyDatabase {
  readonly dataSource: DataSource;
  /** Aplica as migrations pendentes; com `antesDe`, só as anteriores à migration com esse nome. */
  readonly migrar: (antesDe?: string) => Promise<void>;
  /** Fecha a conexão e apaga o banco. */
  readonly destroy: () => Promise<void>;
}

const timestampDe = (migration: string): number => Number(migration.slice(-13));

/**
 * Banco próprio, criado vazio e sem nenhuma migration: o caminho de uma instalação nova. Serve
 * também para gravar dados no schema antigo e então aplicar a migration em teste.
 */
export async function createEmptyDatabase(nome: string): Promise<EmptyDatabase> {
  const url = testDatabaseUrl();
  url.pathname = url.pathname.replace(/_test$/, `_${nome}_test`);
  await dropDatabase(url);
  await ensureDatabaseExists(url);
  const dataSource = await connect(url);
  const { migrations } = dataSource;
  return {
    dataSource,
    async migrar(antesDe) {
      const limite = antesDe === undefined ? Infinity : timestampDe(antesDe);
      Object.assign(dataSource, {
        migrations: migrations.filter((m) => timestampDe(m.name ?? m.constructor.name) < limite),
      });
      await runMigrationsWithLock(dataSource);
    },
    async destroy() {
      await dataSource.destroy();
      await dropDatabase(url);
    },
  };
}
