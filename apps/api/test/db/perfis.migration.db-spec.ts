import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { Perfil } from '@ged/database';
import { ESCOPO, PERFIL_PRONTO, PERMISSOES } from '@ged/types';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Criação dos perfis e migração dos usuários (spec #79, ticket #80), contra Postgres real e em
// bancos próprios: uma instalação nova e uma com usuários do modelo antigo.

const MIGRATION = 'CreatePerfis1782951080000';
// Estes testes leem e gravam o papel, que esta migration tira.
const SAIDA_DO_PAPEL = 'RemoverModeloAntigo1782951096000';

/** As matrizes da spec, transcritas. */
const PRONTOS = {
  'Gestor documental': [
    'VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'GERENCIAR_ARQUIVOS',
    'EXCLUIR', 'GERENCIAR_LIXEIRA', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO', 'TRANSFERIR_RECOLHER',
    'APROVAR_EXCLUSAO',
  ],
  Protocolista: ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'EXCLUIR'],
  Consulta: ['VISUALIZAR', 'BAIXAR'],
  Administrador: [
    'GERENCIAR_USUARIOS_PERFIS', 'GERENCIAR_DEPARTAMENTOS', 'EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO',
    'GERENCIAR_CLASSIFICACAO', 'GERENCIAR_ENDERECAMENTO_TIPOS', 'ACESSAR_TODOS_DEPARTAMENTOS',
    'CONSULTAR_AUDITORIA',
  ],
  Auditor: ['CONSULTAR_AUDITORIA'],
};

const emOrdem = (codigos: readonly string[]) => [...codigos].sort();

async function perfisGravados(dataSource: DataSource) {
  const perfis = await dataSource.getRepository(Perfil).find();
  return Object.fromEntries(perfis.map((p) => [p.nome, { ...p, permissoes: emOrdem(p.permissoes) }]));
}

describe('CreatePerfis em uma instalação nova', () => {
  let banco: EmptyDatabase;

  beforeAll(async () => {
    banco = await createEmptyDatabase('perfis_novo');
    await banco.migrar(SAIDA_DO_PAPEL);
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  it('should have the 5 perfis prontos with exactly the permissões of the spec', async () => {
    const perfis = await perfisGravados(banco.dataSource);

    expect(Object.fromEntries(Object.entries(perfis).map(([nome, p]) => [nome, p.permissoes]))).toEqual(
      Object.fromEntries(Object.entries(PRONTOS).map(([nome, codigos]) => [nome, emOrdem(codigos)])),
    );
    expect(Object.fromEntries(Object.entries(perfis).map(([nome, p]) => [nome, [p.id, p.escopo]]))).toEqual({
      Administrador: [PERFIL_PRONTO.ADMINISTRADOR, 'EMPRESA'],
      Auditor: [PERFIL_PRONTO.AUDITOR, 'EMPRESA'],
      'Gestor documental': [PERFIL_PRONTO.GESTOR_DOCUMENTAL, 'DEPARTAMENTO'],
      Protocolista: [PERFIL_PRONTO.PROTOCOLISTA, 'DEPARTAMENTO'],
      Consulta: [PERFIL_PRONTO.CONSULTA, 'DEPARTAMENTO'],
    });
  });

  it('should store only permissões of the shared list, in the escopo of the perfil', async () => {
    for (const perfil of Object.values(await perfisGravados(banco.dataSource))) {
      const doEscopo = PERMISSOES.filter(({ escopo }) => escopo === perfil.escopo).map(({ codigo }) => codigo);
      expect(doEscopo).toEqual(expect.arrayContaining(perfil.permissoes));
    }
  });

  it('should give no perfil pronto the permissão to open Sigilosos', async () => {
    const semPerfil = PERMISSOES.map(({ codigo }) => codigo).filter(
      (codigo) => !Object.values(PRONTOS).some((codigos) => codigos.includes(codigo)),
    );
    // As duas da Eliminação são de uma migration posterior.
    expect(semPerfil).toEqual(['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO', 'ACESSAR_SIGILOSOS']);
  });

  it('should refuse a second perfil with the same nome in the same escopo', async () => {
    const perfis = banco.dataSource.getRepository(Perfil);

    await expect(perfis.insert({ nome: 'CONSULTA', escopo: ESCOPO.DEPARTAMENTO })).rejects.toThrow(
      'UQ_perfis_escopo_nome',
    );
  });
});

describe('CreatePerfis em uma instalação com usuários', () => {
  let banco: EmptyDatabase;
  let fin: string;
  let rh: string;
  const usuarios: Record<string, string> = {};

  const query = <T>(sql: string, params: unknown[] = []): Promise<T[]> => banco.dataSource.query(sql, params);

  async function usuario(nome: string, role: string, departamentos: readonly string[], ativo = true) {
    const id = randomUUID();
    await query(
      `INSERT INTO "users" ("id", "name", "email", "password_hash", "role", "is_active")
       VALUES ($1, $2, $3, 'x', $4, $5)`,
      [id, nome, `${id}@teste.local`, role, ativo],
    );
    for (const departamento of departamentos) {
      await query(`INSERT INTO "user_departments" ("usuario_id", "departamento_id") VALUES ($1, $2)`, [
        id,
        departamento,
      ]);
    }
    usuarios[nome] = id;
  }

  async function departamento(nome: string, sigla: string): Promise<string> {
    const [{ id }] = await query<{ id: string }>(
      `INSERT INTO "departments" ("nome", "sigla") VALUES ($1, $2) RETURNING "id"`,
      [nome, sigla],
    );
    return id;
  }

  /** De cada usuário, o papel, o perfil da empresa e o perfil em cada departamento. */
  async function situacao() {
    const linhas = await query<{ name: string; role: string; empresa: string | null; sigla: string | null; perfil: string | null }>(
      `SELECT u."name", u."role", pe."nome" AS "empresa", d."sigla", pd."nome" AS "perfil"
       FROM "users" u
       LEFT JOIN "perfis" pe ON pe."id" = u."perfil_empresa_id"
       LEFT JOIN "user_departments" ud ON ud."usuario_id" = u."id"
       LEFT JOIN "departments" d ON d."id" = ud."departamento_id"
       LEFT JOIN "perfis" pd ON pd."id" = ud."perfil_id"`,
    );
    const porUsuario: Record<string, { role: string; empresa: string | null; departamentos: Record<string, string | null> }> = {};
    for (const { name, role, empresa, sigla, perfil } of linhas) {
      porUsuario[name] ??= { role, empresa, departamentos: {} };
      if (sigla !== null) porUsuario[name].departamentos[sigla] = perfil;
    }
    return porUsuario;
  }

  const ESPERADO = {
    Admin: { role: 'ADMIN', empresa: 'Administrador', departamentos: {} },
    'Admin sem departamento': { role: 'ADMIN', empresa: 'Administrador', departamentos: {} },
    'Admin inativo': { role: 'ADMIN', empresa: 'Administrador', departamentos: {} },
    Comum: { role: 'VIEWER', empresa: null, departamentos: { FIN: 'Consulta', RH: 'Consulta' } },
    'Comum sem departamento': { role: 'VIEWER', empresa: null, departamentos: {} },
    'Super Admin': { role: 'SUPER_ADMIN', empresa: null, departamentos: {} },
  };

  beforeAll(async () => {
    banco = await createEmptyDatabase('perfis_usuarios');
    await banco.migrar(MIGRATION);
    fin = await departamento('Financeiro', 'FIN');
    rh = await departamento('RH', 'RH');
    await usuario('Admin', 'ADMIN', [fin, rh]);
    await usuario('Admin sem departamento', 'ADMIN', []);
    await usuario('Admin inativo', 'ADMIN', [fin], false);
    await usuario('Comum', 'VIEWER', [fin, rh]);
    await usuario('Comum sem departamento', 'VIEWER', []);
    await usuario('Super Admin', 'SUPER_ADMIN', [fin]);
    const [{ id: permissao }] = await query<{ id: string }>(
      `INSERT INTO "permissions" ("nome") VALUES ('DOCUMENTS_CREATE') RETURNING "id"`,
    );
    await query(`INSERT INTO "user_permissions" ("usuario_id", "permissao_id") VALUES ($1, $2)`, [
      usuarios['Comum'],
      permissao,
    ]);
    await banco.migrar(SAIDA_DO_PAPEL);
  });

  afterAll(async () => {
    await banco?.destroy();
  });

  it('should turn Admin into Administrador without departamentos and a common user into Consulta in each one', async () => {
    expect(await situacao()).toEqual(ESPERADO);
  });

  it('should not touch the permissões of the old model', async () => {
    const antigas = await query(`SELECT "usuario_id" FROM "user_permissions"`);

    expect(antigas).toEqual([{ usuario_id: usuarios['Comum'] }]);
  });

  it('should refuse a departamento without perfil', async () => {
    await expect(
      query(`INSERT INTO "user_departments" ("usuario_id", "departamento_id") VALUES ($1, $2)`, [
        usuarios['Comum sem departamento'],
        fin,
      ]),
    ).rejects.toThrow('"perfil_id"');
  });

  it('should refuse to remove a perfil in use', async () => {
    const perfis = banco.dataSource.getRepository(Perfil);

    await expect(perfis.delete(PERFIL_PRONTO.CONSULTA)).rejects.toThrow('FK_user_departments_perfil_id');
    await expect(perfis.delete(PERFIL_PRONTO.ADMINISTRADOR)).rejects.toThrow('FK_users_perfil_empresa_id');
  });

  it('should keep the departamentos when reverted, and reach the same result when applied again', async () => {
    const migration = banco.dataSource.migrations.find((m) => m.name === MIGRATION);
    if (!migration) throw new Error(`Migration ${MIGRATION} não carregada.`);
    const runner = banco.dataSource.createQueryRunner();
    try {
      await runner.startTransaction();
      await migration.down(runner);
      const vinculos: unknown = await runner.query(`SELECT "usuario_id" FROM "user_departments"`);
      await migration.up(runner);
      await migration.up(runner);
      await runner.commitTransaction();
      expect(vinculos).toEqual([{ usuario_id: usuarios['Comum'] }, { usuario_id: usuarios['Comum'] }]);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }

    expect(await situacao()).toEqual(ESPERADO);
  });
});
