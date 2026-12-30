import type { MigrationInterface, QueryRunner } from 'typeorm';

// De qual login é cada refresh token (spec #79, ticket #93), para sair encerrar todos os de uma sessão.
// Das sessões já abertas não se sabe: terminam, e a pessoa entra de novo. Pode rodar de novo sem efeito.
export class SessaoDoRefreshToken1782951093000 implements MigrationInterface {
  name = 'SessaoDoRefreshToken1782951093000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "sessao_id" UUID`);
    await queryRunner.query(`DELETE FROM "refresh_tokens" WHERE "sessao_id" IS NULL`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" ALTER COLUMN "sessao_id" SET NOT NULL`);
    // Lido a cada requisição da API.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_refresh_tokens_sessao_id" ON "refresh_tokens" ("sessao_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP COLUMN IF EXISTS "sessao_id"`);
  }
}
