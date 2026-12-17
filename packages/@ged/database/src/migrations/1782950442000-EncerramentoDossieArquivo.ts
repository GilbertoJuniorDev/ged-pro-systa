import type { MigrationInterface, QueryRunner } from 'typeorm';

// Encerrar e reabrir (spec #30, #42). O Dossiê troca `is_active` por `status` (ABERTO,
// ENCERRADO) com `data_abertura` e `data_encerramento`: o encerramento inicia a contagem
// dos prazos por ENCERRAMENTO_DOSSIE. Dossiê inativo vira ENCERRADO na data da última
// alteração. No Arquivo, o status FECHADO passa a se chamar ENCERRADO.
export class EncerramentoDossieArquivo1782950442000 implements MigrationInterface {
  name = 'EncerramentoDossieArquivo1782950442000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "dossies_status_enum" AS ENUM ('ABERTO', 'ENCERRADO')`);
    await queryRunner.query(`
      ALTER TABLE "dossies"
      ADD COLUMN "status" "dossies_status_enum" NOT NULL DEFAULT 'ABERTO',
      ADD COLUMN "data_abertura" DATE NOT NULL DEFAULT CURRENT_DATE,
      ADD COLUMN "data_encerramento" DATE
    `);
    await queryRunner.query(`
      UPDATE "dossies"
      SET "data_abertura" = "created_at"::date,
          "status" = CASE WHEN "is_active" THEN 'ABERTO' ELSE 'ENCERRADO' END::"dossies_status_enum",
          "data_encerramento" = CASE WHEN "is_active" THEN NULL ELSE "updated_at"::date END
    `);
    await queryRunner.query(`ALTER TABLE "dossies" DROP COLUMN "is_active"`);

    await queryRunner.query(`ALTER TYPE "arquivos_status_enum" RENAME VALUE 'FECHADO' TO 'ENCERRADO'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "arquivos_status_enum" RENAME VALUE 'ENCERRADO' TO 'FECHADO'`);

    await queryRunner.query(
      `ALTER TABLE "dossies" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true`,
    );
    await queryRunner.query(`UPDATE "dossies" SET "is_active" = ("status" = 'ABERTO')`);
    await queryRunner.query(`
      ALTER TABLE "dossies"
      DROP COLUMN "status",
      DROP COLUMN "data_abertura",
      DROP COLUMN "data_encerramento"
    `);
    await queryRunner.query(`DROP TYPE "dossies_status_enum"`);
  }
}
