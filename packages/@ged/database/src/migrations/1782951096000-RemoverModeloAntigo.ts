import type { MigrationInterface, QueryRunner } from 'typeorm';

// Cópia de propósito do id do perfil pronto Administrador: a migration não muda se ele mudar.
const ADMINISTRADOR = '15391a86-b358-4449-8d05-ccb232a39b31';

const objeto = (coluna: string): string => `jsonb_typeof("${coluna}") = 'object'`;

// O modelo antigo sai (spec #79, ticket #96): o papel do usuário, os módulos, as permissões cadastradas e as
// dadas a cada pessoa. Do papel fica só quem é Super Admin. Para, sem alterar nada, se um administrador do
// modelo antigo estiver sem perfil da empresa: ele perderia o acesso. Pode rodar de novo sem efeito.
export class RemoverModeloAntigo1782951096000 implements MigrationInterface {
  name = 'RemoverModeloAntigo1782951096000';

  async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('users', 'role'))) return;
    await queryRunner.query(`LOCK TABLE "users" IN ACCESS EXCLUSIVE MODE`);
    await this.conferirPerfis(queryRunner);
    await this.guardarNomesNaAuditoria(queryRunner);

    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "super_admin" BOOLEAN NOT NULL DEFAULT false`);
    await queryRunner.query(`UPDATE "users" SET "super_admin" = true WHERE "role" = 'SUPER_ADMIN'`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_role_enum"`);
    for (const tabela of ['user_permissions', 'permissions', 'modules']) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${tabela}"`);
    }
  }

  // Volta a estrutura e o papel de cada pessoa. Não voltam as linhas de módulos, de permissões e das permissões
  // dadas a cada pessoa. Os nomes gravados na Auditoria ficam.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "users_role_enum" AS ENUM ('ADMIN', 'VIEWER', 'SUPER_ADMIN')`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN "role" "users_role_enum" NOT NULL DEFAULT 'VIEWER'`);
    await queryRunner.query(`UPDATE "users" SET "role" = 'ADMIN' WHERE "perfil_empresa_id" = $1`, [ADMINISTRADOR]);
    await queryRunner.query(`UPDATE "users" SET "role" = 'SUPER_ADMIN' WHERE "super_admin"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "super_admin"`);

    await queryRunner.query(`
      CREATE TABLE "modules" (
        "id"         UUID      NOT NULL DEFAULT gen_random_uuid(),
        "nome"       VARCHAR   NOT NULL,
        "slug"       VARCHAR   NOT NULL,
        "descricao"  VARCHAR,
        "icone"      VARCHAR,
        "ordem"      INT       NOT NULL DEFAULT 0,
        "is_active"  BOOLEAN   NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_modulos_id"   PRIMARY KEY ("id"),
        CONSTRAINT "UQ_modulos_nome" UNIQUE ("nome"),
        CONSTRAINT "UQ_modulos_slug" UNIQUE ("slug")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "permissions" (
        "id"         UUID      NOT NULL DEFAULT gen_random_uuid(),
        "nome"       VARCHAR   NOT NULL,
        "descricao"  VARCHAR,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        "modulo_id"  UUID,
        CONSTRAINT "PK_permissoes_id"        PRIMARY KEY ("id"),
        CONSTRAINT "UQ_permissoes_nome"      UNIQUE ("nome"),
        CONSTRAINT "FK_permissoes_modulo_id" FOREIGN KEY ("modulo_id") REFERENCES "modules" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "user_permissions" (
        "id"           UUID      NOT NULL DEFAULT gen_random_uuid(),
        "usuario_id"   UUID      NOT NULL,
        "permissao_id" UUID      NOT NULL,
        "created_at"   TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_usuario_permissoes_id"                PRIMARY KEY ("id"),
        CONSTRAINT "UQ_usuario_permissoes_usuario_permissao" UNIQUE ("usuario_id", "permissao_id"),
        CONSTRAINT "FK_usuario_permissoes_usuario_id"        FOREIGN KEY ("usuario_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_usuario_permissoes_permissao_id"      FOREIGN KEY ("permissao_id")
          REFERENCES "permissions" ("id") ON DELETE CASCADE
      )
    `);
  }

  /** No departamento o perfil já é obrigatório; quem não está em nenhum não tem acesso a perder. */
  private async conferirPerfis(queryRunner: QueryRunner): Promise<void> {
    const faltam: { id: string }[] = await queryRunner.query(
      `SELECT "id" FROM "users" WHERE "role" = 'ADMIN' AND "perfil_empresa_id" IS NULL ORDER BY "created_at", "id"`,
    );
    if (faltam.length === 0) return;
    throw new Error(
      `A atualização parou: ${faltam.length} usuário(s) com o papel ADMIN sem perfil da empresa, que perderia(m) o acesso. ` +
        `Nada foi alterado por esta migration. Para cada um, dê um perfil ` +
        `(UPDATE "users" SET "perfil_empresa_id" = '<id de "perfis" com "escopo" EMPRESA>' WHERE "id" = '...') ` +
        `ou, se não deve administrar, UPDATE "users" SET "role" = 'VIEWER' WHERE "id" = '...'. Depois inicie de novo. ` +
        `Usuários: ${faltam.map(({ id }) => id).join(', ')}`,
    );
  }

  /**
   * Retirar uma permissão gravava só o id dela, e o cadastro de permissões gravava só o id do módulo. O nome,
   * que estava nas tabelas que saem, entra no registro. O que ele já dizia não muda.
   */
  private async guardarNomesNaAuditoria(queryRunner: QueryRunner): Promise<void> {
    // Uma permissão que já não existe tem o nome nos registros de quando foi criada, alterada ou dada.
    await queryRunner.query(`
      CREATE TEMPORARY TABLE "nomes_do_modelo_antigo" ON COMMIT DROP AS
      SELECT DISTINCT ON ("campo", "id") "campo", "id", "nome" FROM (
        SELECT 'permissao' AS "campo", "id"::text AS "id", "nome", 'infinity'::timestamp AS "quando" FROM "permissions"
        UNION ALL
        SELECT 'modulo', "id"::text, "nome", 'infinity'::timestamp FROM "modules"
        UNION ALL
        SELECT 'permissao', d->>'id', d->>'nome', a."created_at"
        FROM "audit_logs" a, LATERAL (VALUES (a."dados_novos"), (a."dados_anteriores")) AS v(d)
        WHERE a."entidade" IN ('Permission', 'Permissao') AND jsonb_typeof(d) = 'object'
        UNION ALL
        SELECT 'permissao', d->>'permissaoId', d->>'permissaoNome', a."created_at"
        FROM "audit_logs" a, LATERAL (VALUES (a."dados_novos"), (a."dados_anteriores")) AS v(d)
        WHERE jsonb_typeof(d) = 'object' AND jsonb_exists(d, 'permissaoNome')
      ) AS "conhecidos"
      WHERE "id" IS NOT NULL AND "nome" IS NOT NULL
      ORDER BY "campo", "id", "quando" DESC
    `);
    for (const coluna of ['dados_anteriores', 'dados_novos']) {
      for (const campo of ['permissao', 'modulo']) {
        await queryRunner.query(
          `UPDATE "audit_logs" a SET "${coluna}" = a."${coluna}" || jsonb_build_object('${campo}Nome', n."nome")
           FROM "nomes_do_modelo_antigo" n
           WHERE ${objeto(coluna)} AND n."campo" = '${campo}' AND n."id" = a."${coluna}"->>'${campo}Id'
             AND NOT jsonb_exists(a."${coluna}", '${campo}Nome')`,
        );
      }
    }
  }
}
