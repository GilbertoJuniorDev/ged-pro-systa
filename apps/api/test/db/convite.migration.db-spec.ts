import type { DataSource } from 'typeorm';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// O Convite e o último acesso (spec #79, ticket #94), contra Postgres real e em bancos próprios.

const MIGRATION = 'ConviteEUltimoAcesso1782951094000';
// Estes testes leem e gravam o papel, que esta migration tira.
const SAIDA_DO_PAPEL = 'RemoverModeloAntigo1782951096000';
const COLUNAS = ['convite_codigo_hash', 'convite_enviado_em', 'convite_expira_em', 'convite_pendente', 'ultimo_acesso_em'];

type Linha = Record<string, unknown>;

const contas = (dataSource: DataSource): Promise<Linha[]> => dataSource.query('SELECT * FROM "users" ORDER BY "email"');

const colunas = async (dataSource: DataSource): Promise<unknown[]> => {
  const achadas = await dataSource.query<Linha[]>(
    `SELECT "column_name" FROM "information_schema"."columns"
     WHERE "table_name" = 'users' AND "column_name" = ANY($1) ORDER BY 1`,
    [COLUNAS],
  );
  return achadas.map(({ column_name }) => column_name);
};

const inserir = (dataSource: DataSource, email: string, extra: Linha = {}): Promise<{ id: string }[]> => {
  const dados = { name: email, email, password_hash: `hash-${email}`, role: 'VIEWER', ...extra };
  return dataSource.query(
    `INSERT INTO "users" (${Object.keys(dados).map((c) => `"${c}"`).join(', ')})
     VALUES (${Object.keys(dados).map((_c, i) => `$${i + 1}`).join(', ')}) RETURNING "id"`,
    Object.values(dados),
  );
};

const naAuditoria = (dataSource: DataSource, usuario: string, acao: string, quando: string) =>
  dataSource.query(
    `INSERT INTO "audit_logs" ("usuario_id", "acao", "entidade", "entidade_id", "created_at") VALUES ($1, $2, 'User', ($1::uuid)::text, $3)`,
    [usuario, acao, quando],
  );

describe('ConviteEUltimoAcesso em uma instalação nova', () => {
  let banco: EmptyDatabase;

  beforeAll(async () => {
    banco = await createEmptyDatabase('convite_novo');
    await banco.migrar(SAIDA_DO_PAPEL);
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should require a password of everyone but who has a pending Convite', async () => {
    const { dataSource } = banco;
    expect(await colunas(dataSource)).toEqual(COLUNAS);
    await inserir(dataSource, 'com-senha@teste.local');
    await inserir(dataSource, 'convidada@teste.local', { password_hash: null, convite_pendente: true });

    await expect(inserir(dataSource, 'a@teste.local', { password_hash: null })).rejects.toThrow('CHK_users_convite_ou_senha');
    await expect(inserir(dataSource, 'b@teste.local', { convite_pendente: true })).rejects.toThrow('CHK_users_convite_ou_senha');
  });
});

describe('ConviteEUltimoAcesso em uma instalação com pessoas', () => {
  let banco: EmptyDatabase;
  let antes: Linha[];

  beforeAll(async () => {
    banco = await createEmptyDatabase('convite_pessoas');
    const { dataSource } = banco;
    await banco.migrar(MIGRATION);
    const [ana] = await inserir(dataSource, 'ana@teste.local', { role: 'ADMIN' });
    await inserir(dataSource, 'bia@teste.local', { is_active: false });
    const [caio] = await inserir(dataSource, 'caio@teste.local');
    if (!ana || !caio) throw new Error('Pessoas não gravadas.');
    await naAuditoria(dataSource, ana.id, 'LOGIN', '2026-05-01T10:00:00Z');
    await naAuditoria(dataSource, ana.id, 'LOGIN', '2026-06-02T11:30:00Z');
    await naAuditoria(dataSource, ana.id, 'LOGOUT', '2026-06-03T09:00:00Z');
    await naAuditoria(dataSource, caio.id, 'LOGOUT', '2026-06-03T09:00:00Z');
    antes = await contas(dataSource);
    await banco.migrar(SAIDA_DO_PAPEL);
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  const depois = () =>
    antes.map((conta) => ({
      ...conta,
      convite_pendente: false, convite_codigo_hash: null, convite_expira_em: null, convite_enviado_em: null,
      ultimo_acesso_em: conta.email === 'ana@teste.local' ? new Date('2026-06-02T11:30:00Z') : null,
    }));

  it('should keep every person and password, with nobody pending, and take the last login from the Auditoria', async () => {
    expect(antes).toHaveLength(3);
    expect(await contas(banco.dataSource)).toEqual(depois());
  });

  it('should come back to what it was when reverted, and be applied again, also twice', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await migration.down(runner);
      expect(await contas(banco.dataSource)).toEqual(antes);
      expect(await colunas(banco.dataSource)).toEqual([]);
      await expect(inserir(banco.dataSource, 'x@teste.local', { password_hash: null })).rejects.toThrow('password_hash');

      await migration.up(runner);
      await inserir(banco.dataSource, 'dora@teste.local', {
        password_hash: null, convite_pendente: true, convite_codigo_hash: 'a'.repeat(64),
      });
      const convidadas = await contas(banco.dataSource);
      await migration.up(runner);
      expect(await contas(banco.dataSource)).toEqual(convidadas);
      expect(convidadas.slice(0, 3)).toEqual(depois());

      // Quem não tinha aceitado continua cadastrado e sem senha que sirva.
      await migration.down(runner);
      const [dora] = await banco.dataSource.query<Linha[]>(`SELECT * FROM "users" WHERE "email" = 'dora@teste.local'`);
      expect(dora?.password_hash).toBe('sem-senha');
    } finally {
      await runner.release();
    }
  });
});
