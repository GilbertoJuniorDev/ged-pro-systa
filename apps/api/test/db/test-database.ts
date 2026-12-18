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

async function ensureDatabaseExists(url: URL): Promise<void> {
  const database = url.pathname.replace(/^\//, '');
  const adminUrl = new URL(url.toString());
  adminUrl.pathname = '/postgres';
  const admin = new DataSource({ type: 'postgres', url: adminUrl.toString() });
  await admin.initialize();
  try {
    const rows: unknown[] = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      database,
    ]);
    if (rows.length === 0) {
      // Nome já validado (sufixo _test); identificador entre aspas.
      await admin.query(`CREATE DATABASE "${database.replace(/"/g, '""')}"`);
    }
  } finally {
    await admin.destroy();
  }
}

// DataSource com todas as entidades e o schema das migrations aplicado.
export async function createTestDataSource(): Promise<DataSource> {
  const url = testDatabaseUrl();
  await ensureDatabaseExists(url);
  const dataSource = new DataSource({
    type: 'postgres',
    url: url.toString(),
    entities: [join(DATABASE_SRC, 'entities', '*.entity.ts')],
    migrations: [join(DATABASE_SRC, 'migrations', '[0-9]*-*.ts')],
    synchronize: false,
  });
  await dataSource.initialize();
  await runMigrationsWithLock(dataSource);
  return dataSource;
}
