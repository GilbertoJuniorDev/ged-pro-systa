import type { MigrationInterface, QueryRunner } from 'typeorm';

// Convite por e-mail e último acesso (spec #79, ticket #94). Quem já existe tem senha e segue entrando
// com ela: ninguém passa a ter Convite pendente. O último acesso começa com o último login que a
// Auditoria registrou, quando há um. Pode rodar de novo sem efeito.
export class ConviteEUltimoAcesso1782951094000 implements MigrationInterface {
  name = 'ConviteEUltimoAcesso1782951094000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ALTER COLUMN "password_hash" DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS "convite_pendente" BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "convite_codigo_hash" VARCHAR(64),
        ADD COLUMN IF NOT EXISTS "convite_expira_em" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "convite_enviado_em" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "ultimo_acesso_em" TIMESTAMPTZ
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_convite_codigo_hash" ON "users" ("convite_codigo_hash")`,
    );
    // Sem senha se, e só se, o Convite está pendente.
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CHK_users_convite_ou_senha"`);
    await queryRunner.query(`
      ALTER TABLE "users" ADD CONSTRAINT "CHK_users_convite_ou_senha"
        CHECK ("convite_pendente" = ("password_hash" IS NULL))
    `);
    await queryRunner.query(`
      UPDATE "users" SET "ultimo_acesso_em" = "logins"."ultimo"
      FROM (
        SELECT "usuario_id", MAX("created_at") AS "ultimo" FROM "audit_logs"
        WHERE "acao" = 'LOGIN' AND "usuario_id" IS NOT NULL
        GROUP BY "usuario_id"
      ) AS "logins"
      WHERE "logins"."usuario_id" = "users"."id" AND "users"."ultimo_acesso_em" IS NULL
    `);
  }

  // Quem ainda não aceitou o Convite continua sem entrar: fica com um valor que não é o resumo de
  // nenhuma senha, e a recuperação de senha passa a ser o caminho.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CHK_users_convite_ou_senha"`);
    await queryRunner.query(`UPDATE "users" SET "password_hash" = 'sem-senha' WHERE "password_hash" IS NULL`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_convite_codigo_hash"`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "convite_pendente",
        DROP COLUMN IF EXISTS "convite_codigo_hash",
        DROP COLUMN IF EXISTS "convite_expira_em",
        DROP COLUMN IF EXISTS "convite_enviado_em",
        DROP COLUMN IF EXISTS "ultimo_acesso_em",
        ALTER COLUMN "password_hash" SET NOT NULL
    `);
  }
}
