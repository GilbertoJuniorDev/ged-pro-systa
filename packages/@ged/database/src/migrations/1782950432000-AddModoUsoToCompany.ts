import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Modo de uso da instância (RED/GED) em `company` e armazenamento contratado
 * em `subscription`.
 *
 * O DEFAULT 'GED' do ADD COLUMN coloca as instâncias existentes em GED — o
 * comportamento que elas já tinham (séries, prazos, fases).
 */
export class AddModoUsoToCompany1782950432000 implements MigrationInterface {
  name = 'AddModoUsoToCompany1782950432000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "company_modo_uso_enum" AS ENUM ('RED', 'GED')`);
    await queryRunner.query(`
      ALTER TABLE "company"
        ADD COLUMN "modo_uso" "company_modo_uso_enum" NOT NULL DEFAULT 'GED',
        ADD COLUMN "modo_alterado_em" TIMESTAMPTZ NULL
    `);
    await queryRunner.query(`ALTER TABLE "subscription" ADD COLUMN "armazenamento_contratado" INTEGER NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscription" DROP COLUMN IF EXISTS "armazenamento_contratado"`);
    await queryRunner.query(`
      ALTER TABLE "company"
        DROP COLUMN IF EXISTS "modo_alterado_em",
        DROP COLUMN IF EXISTS "modo_uso"
    `);
    await queryRunner.query(`DROP TYPE IF EXISTS "company_modo_uso_enum"`);
  }
}
