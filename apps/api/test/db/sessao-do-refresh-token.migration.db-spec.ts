import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// De qual login é cada refresh token (spec #79, ticket #93), contra Postgres real e num banco próprio.

const MIGRATION = 'SessaoDoRefreshToken1782951093000';
/** A seguinte: parar antes dela deixa a deste teste por último, para o revert. */
const SEGUINTE = 'ConviteEUltimoAcesso1782951094000';

describe('SessaoDoRefreshToken com sessões já abertas', () => {
  let banco: EmptyDatabase;

  beforeAll(async () => {
    banco = await createEmptyDatabase('sessao_do_token');
    await banco.migrar(MIGRATION);
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should end them, keep the people and require the session from then on, until the revert', async () => {
    const { dataSource } = banco;
    const [{ id }] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO "users" ("name", "email", "password_hash", "role") VALUES ('Ana', 'ana@teste.local', 'x', 'VIEWER') RETURNING "id"`,
    );
    const abrir = (token: string) =>
      dataSource.query(`INSERT INTO "refresh_tokens" ("token", "user_id", "expires_at") VALUES ($1, $2, now() + INTERVAL '1 day')`, [token, id]);
    await abrir('antes');

    await banco.migrar(SEGUINTE);

    expect(await dataSource.query('SELECT 1 FROM "refresh_tokens"')).toEqual([]);
    expect(await dataSource.query('SELECT "id" FROM "users"')).toEqual([{ id }]);
    await expect(abrir('depois')).rejects.toThrow('sessao_id');

    await dataSource.undoLastMigration();
    await abrir('desfeita');
    await banco.migrar();
    expect(await dataSource.query('SELECT 1 FROM "refresh_tokens"')).toEqual([]);
  });
});
