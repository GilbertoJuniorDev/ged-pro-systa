import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { seedAdmin } from '@/database/seeds/admin.seed';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// A saída do modelo antigo (spec #79, ticket #96), contra Postgres real e em bancos próprios.

const MIGRATION = 'RemoverModeloAntigo1782951096000';
/** A seguinte: parar antes dela deixa a deste teste por último, para o revert. */
const SEGUINTE = 'GestaoDocumental1782951100000';
const PRIMEIRA_DO_BLOCO = 'CreatePerfis1782951080000';
const ADMINISTRADOR = '15391a86-b358-4449-8d05-ccb232a39b31';

type Linha = Record<string, unknown>;

const TABELAS_ANTIGAS = ['modules', 'permissions', 'user_permissions'];

/** Colunas, restrições e índices do que esta migration mexe, como o banco os descreve. */
async function estrutura(dataSource: DataSource): Promise<Linha> {
  const tabelas = [...TABELAS_ANTIGAS, 'users'];
  return {
    colunas: await dataSource.query(
      `SELECT "table_name", "column_name", "data_type", "udt_name", "is_nullable", "column_default"
       FROM "information_schema"."columns" WHERE "table_schema" = 'public' AND "table_name" = ANY($1) ORDER BY 1, 2`,
      [tabelas],
    ),
    restricoes: await dataSource.query(
      `SELECT "conrelid"::regclass::text AS "tabela", "conname", pg_get_constraintdef("oid") AS "definicao"
       FROM "pg_constraint" WHERE "conrelid"::regclass::text = ANY($1) ORDER BY 1, 2`,
      [tabelas],
    ),
    valoresDePapel: await dataSource.query(
      `SELECT e."enumlabel" FROM "pg_enum" e JOIN "pg_type" t ON t."oid" = e."enumtypid"
       WHERE t."typname" = 'users_role_enum' ORDER BY e."enumsortorder"`,
    ),
  };
}

async function restos(dataSource: DataSource): Promise<unknown[]> {
  const linhas: { nome: string }[] = await dataSource.query(
    `SELECT "table_name"::text AS "nome" FROM "information_schema"."tables"
       WHERE "table_schema" = 'public' AND "table_name" = ANY($1)
     UNION ALL SELECT "column_name"::text FROM "information_schema"."columns" WHERE "table_name" = 'users' AND "column_name" = 'role'
     UNION ALL SELECT "typname"::text FROM "pg_type" WHERE "typname" = 'users_role_enum'`,
    [TABELAS_ANTIGAS],
  );
  return linhas.map(({ nome }) => nome);
}

const pessoas = (dataSource: DataSource): Promise<Linha[]> =>
  dataSource.query(
    `SELECT u."name", u."super_admin", u."is_active", pe."nome" AS "empresa",
       (SELECT json_object_agg(d."sigla", p."nome") FROM "user_departments" ud
          JOIN "departments" d ON d."id" = ud."departamento_id" JOIN "perfis" p ON p."id" = ud."perfil_id"
          WHERE ud."usuario_id" = u."id") AS "departamentos"
     FROM "users" u LEFT JOIN "perfis" pe ON pe."id" = u."perfil_empresa_id" ORDER BY u."name"`,
  );

async function usuario(dataSource: DataSource, name: string, role: string, ativo = true): Promise<string> {
  const id = randomUUID();
  await dataSource.query(
    `INSERT INTO "users" ("id", "name", "email", "password_hash", "role", "is_active") VALUES ($1, $2, $3, 'x', $4, $5)`,
    [id, name, `${id}@teste.local`, role, ativo],
  );
  return id;
}

const inserir = async (dataSource: DataSource, sql: string, params: unknown[] = []): Promise<string> => {
  const [{ id }]: { id: string }[] = await dataSource.query(`${sql} RETURNING "id"`, params);
  return id;
};

describe('RemoverModeloAntigo em uma instalação nova', () => {
  let banco: EmptyDatabase;
  beforeAll(async () => {
    banco = await createEmptyDatabase('modelo_antigo_nova');
    await banco.migrar();
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should leave nothing of the old model', async () => {
    expect(await restos(banco.dataSource)).toEqual([]);
  });

  it('should have only the Super Admin after the initial seed, however many times it runs', async () => {
    const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
    Object.assign(process.env, { SEED_ADMIN_EMAIL: 'Systa@teste.local', SEED_ADMIN_PASSWORD: 'Primeira-Senha-1' });
    try {
      await seedAdmin(banco.dataSource);
      process.env.SEED_ADMIN_EMAIL = 'systa@TESTE.local';
      await seedAdmin(banco.dataSource);
    } finally {
      Object.assign(process.env, { SEED_ADMIN_EMAIL: SEED_ADMIN_EMAIL ?? '', SEED_ADMIN_PASSWORD: SEED_ADMIN_PASSWORD ?? '' });
    }

    expect(await pessoas(banco.dataSource)).toEqual([
      { name: 'Administrador', super_admin: true, is_active: true, empresa: null, departamentos: null },
    ]);
  });
});

describe('RemoverModeloAntigo em uma instalação de antes dos perfis', () => {
  let banco: EmptyDatabase;
  let antes: Linha;
  let auditoriaAntes: Linha[];

  const auditoria = (): Promise<Linha[]> =>
    banco.dataSource.query('SELECT * FROM "audit_logs" ORDER BY "acao", "created_at"');
  const registrar = (acao: string, entidade: string, anteriores: unknown, novos: unknown, quando = '2026-01-01') =>
    banco.dataSource.query(
      `INSERT INTO "audit_logs" ("acao", "entidade", "dados_anteriores", "dados_novos", "created_at") VALUES ($1, $2, $3, $4, $5)`,
      [acao, entidade, anteriores && JSON.stringify(anteriores), novos && JSON.stringify(novos), quando],
    );
  const dados = async (acao: string): Promise<unknown[]> =>
    (await auditoria()).filter((r) => r['acao'] === acao).map((r) => [r['dados_anteriores'], r['dados_novos']]);

  const removida = randomUUID();
  const desconhecida = randomUUID();
  let modulo: string;
  let editar: string;

  beforeAll(async () => {
    banco = await createEmptyDatabase('modelo_antigo_dados');
    const { dataSource } = banco;
    await banco.migrar(PRIMEIRA_DO_BLOCO);
    const fin = await inserir(dataSource, `INSERT INTO "departments" ("nome", "sigla") VALUES ('Financeiro', 'FIN')`);
    const rh = await inserir(dataSource, `INSERT INTO "departments" ("nome", "sigla") VALUES ('RH', 'RH')`);
    const ids = {
      admin: await usuario(dataSource, 'Admin', 'ADMIN'),
      inativo: await usuario(dataSource, 'Admin inativo', 'ADMIN', false),
      comum: await usuario(dataSource, 'Comum', 'VIEWER'),
      solto: await usuario(dataSource, 'Comum sem departamento', 'VIEWER'),
      systa: await usuario(dataSource, 'Systa', 'SUPER_ADMIN'),
    };
    for (const [pessoa, departamento] of [[ids.admin, fin], [ids.comum, fin], [ids.comum, rh], [ids.systa, rh]]) {
      await dataSource.query(`INSERT INTO "user_departments" ("usuario_id", "departamento_id") VALUES ($1, $2)`, [
        pessoa, departamento,
      ]);
    }
    modulo = await inserir(dataSource, `INSERT INTO "modules" ("nome", "slug") VALUES ('Documentos', 'documentos')`);
    editar = await inserir(dataSource, `INSERT INTO "permissions" ("nome", "modulo_id") VALUES ('DOCUMENTS_EDIT', $1)`, [modulo]);
    await dataSource.query(`INSERT INTO "user_permissions" ("usuario_id", "permissao_id") VALUES ($1, $2), ($3, $2)`, [
      ids.comum, editar, ids.solto,
    ]);

    await registrar('ASSIGN_PERMISSION', 'UserPermission', null, { permissaoId: editar, permissaoNome: 'NOME_DA_EPOCA' });
    await registrar('CREATE_PERMISSION', 'Permission', null, { id: removida, nome: 'LOGS_VIEW', moduloId: modulo });
    await registrar('REVOKE_PERMISSION', 'UserPermission', { usuarioId: ids.comum, permissaoId: editar }, null, '2026-01-01');
    await registrar('REVOKE_PERMISSION', 'UserPermission', { usuarioId: ids.comum, permissaoId: removida }, null, '2026-01-02');
    await registrar('REVOKE_PERMISSION', 'UserPermission', { usuarioId: ids.comum, permissaoId: desconhecida }, null, '2026-01-03');
    await registrar('REVOKE_PERMISSION', 'UserPermission', ['formato', 'estranho'], { permissaoId: null }, '2026-01-04');
    await registrar('ATUALIZAR_USUARIO', 'User', { role: 'VIEWER' }, { role: 'ADMIN' });

    await banco.migrar(MIGRATION);
    antes = await estrutura(dataSource);
    auditoriaAntes = await auditoria();
    await banco.migrar(SEGUINTE);
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  const DEPOIS = [
    { name: 'Admin', super_admin: false, is_active: true, empresa: 'Administrador', departamentos: null },
    { name: 'Admin inativo', super_admin: false, is_active: false, empresa: 'Administrador', departamentos: null },
    { name: 'Comum', super_admin: false, is_active: true, empresa: null, departamentos: { FIN: 'Consulta', RH: 'Consulta' } },
    { name: 'Comum sem departamento', super_admin: false, is_active: true, empresa: null, departamentos: null },
    { name: 'Systa', super_admin: true, is_active: true, empresa: null, departamentos: null },
  ];

  it('should keep the perfis of everyone, and as Super Admin only who already was', async () => {
    expect(await pessoas(banco.dataSource)).toEqual(DEPOIS);
    expect(await restos(banco.dataSource)).toEqual([]);
  });

  it('should write in the old audit records the names that only the removed tables knew', async () => {
    expect(await dados('REVOKE_PERMISSION')).toEqual([
      [expect.objectContaining({ permissaoId: editar, permissaoNome: 'DOCUMENTS_EDIT' }), null],
      [expect.objectContaining({ permissaoId: removida, permissaoNome: 'LOGS_VIEW' }), null],
      [{ usuarioId: expect.any(String), permissaoId: desconhecida }, null],
      [['formato', 'estranho'], { permissaoId: null }],
    ]);
    expect(await dados('CREATE_PERMISSION')).toEqual([
      [null, { id: removida, nome: 'LOGS_VIEW', moduloId: modulo, moduloNome: 'Documentos' }],
    ]);
  });

  it('should only add to the Auditoria: no record is lost and nothing it said changes', async () => {
    const semOsNomes = (valor: unknown): unknown => {
      if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return valor;
      const { permissaoNome: _permissao, moduloNome: _modulo, ...resto } = valor as Linha;
      return resto;
    };
    const semNomes = (linhas: Linha[]) =>
      linhas.map((l) => ({ ...l, dados_anteriores: semOsNomes(l['dados_anteriores']), dados_novos: semOsNomes(l['dados_novos']) }));

    expect(semNomes(await auditoria())).toEqual(semNomes(auditoriaAntes));
    expect(await dados('ASSIGN_PERMISSION')).toEqual([[null, { permissaoId: editar, permissaoNome: 'NOME_DA_EPOCA' }]]);
  });

  it('should give back the old structure on revert, with each papel, and take it away again', async () => {
    const { dataSource } = banco;
    await dataSource.undoLastMigration();

    expect(await estrutura(dataSource)).toEqual(antes);
    expect(await dataSource.query('SELECT "name", "role" FROM "users" ORDER BY "name"')).toEqual([
      { name: 'Admin', role: 'ADMIN' },
      { name: 'Admin inativo', role: 'ADMIN' },
      { name: 'Comum', role: 'VIEWER' },
      { name: 'Comum sem departamento', role: 'VIEWER' },
      { name: 'Systa', role: 'SUPER_ADMIN' },
    ]);
    // Os cadastros não voltam.
    for (const tabela of TABELAS_ANTIGAS) expect(await dataSource.query(`SELECT * FROM "${tabela}"`)).toEqual([]);

    await banco.migrar();
    expect(await pessoas(dataSource)).toEqual(DEPOIS);
    expect(await restos(dataSource)).toEqual([]);
  });
});

describe('RemoverModeloAntigo quando falta perfil a alguém', () => {
  let banco: EmptyDatabase;
  let semPerfil: string[];
  beforeAll(async () => {
    banco = await createEmptyDatabase('modelo_antigo_falta');
    const { dataSource } = banco;
    await banco.migrar(MIGRATION);
    await usuario(dataSource, 'Comum', 'VIEWER');
    semPerfil = [await usuario(dataSource, 'Admin', 'ADMIN'), await usuario(dataSource, 'Admin inativo', 'ADMIN', false)];
    const permissao = await inserir(dataSource, `INSERT INTO "permissions" ("nome") VALUES ('DOCUMENTS_EDIT')`);
    await dataSource.query(`INSERT INTO "audit_logs" ("acao", "dados_anteriores") VALUES ('REVOKE_PERMISSION', $1)`, [
      JSON.stringify({ permissaoId: permissao }),
    ]);
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  it('should stop, say who is missing it and what to do, and change nothing; then go on once it is fixed', async () => {
    const { dataSource } = banco;
    const antes = await estrutura(dataSource);
    const auditoria = () => dataSource.query('SELECT * FROM "audit_logs"');
    const registros = await auditoria();

    const erro: Error = await banco.migrar().then(
      () => Promise.reject(new Error('A migration deveria ter parado')),
      (motivo: Error) => motivo,
    );

    expect(erro.message).toContain('2 usuário(s) com o papel ADMIN sem perfil da empresa');
    for (const id of semPerfil) expect(erro.message).toContain(id);
    expect(erro.message).toContain('Nada foi alterado');
    expect(erro.message).not.toContain('@teste.local');
    expect(await estrutura(dataSource)).toEqual(antes);
    expect(await auditoria()).toEqual(registros);

    await dataSource.query('UPDATE "users" SET "perfil_empresa_id" = $1 WHERE "id" = $2', [ADMINISTRADOR, semPerfil[0]]);
    await dataSource.query(`UPDATE "users" SET "role" = 'VIEWER' WHERE "id" = $1`, [semPerfil[1]]);
    await banco.migrar();

    expect(await pessoas(dataSource)).toMatchObject([
      { name: 'Admin', super_admin: false, empresa: 'Administrador' },
      { name: 'Admin inativo', super_admin: false, empresa: null },
      { name: 'Comum', super_admin: false, empresa: null },
    ]);
  });
});
