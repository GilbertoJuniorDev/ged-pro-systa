import type { MigrationInterface, QueryRunner } from 'typeorm';

// Fases (spec #30, #41): o enum passa a CORRENTE, INTERMEDIARIA e PERMANENTE, e as colunas
// fase_corrente_desde / fase_intermediario_desde viram um único `fase_desde` — a data em
// que o Documento entrou na Fase atual (o histórico de Fases fica na auditoria). A
// migração preserva a data da Fase atual de cada Documento.
export class FasePermanenteEFaseDesde1782950441000 implements MigrationInterface {
  name = 'FasePermanenteEFaseDesde1782950441000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ADD COLUMN "fase_desde" DATE`);
    await queryRunner.query(`
      UPDATE "documents"
      SET "fase_desde" = CASE
        WHEN "fase"::text = 'INTERMEDIARIO'
          THEN COALESCE("fase_intermediario_desde", "fase_corrente_desde")
        ELSE "fase_corrente_desde"
      END
    `);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "fase_desde" SET NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "documents" ALTER COLUMN "fase_desde" SET DEFAULT CURRENT_DATE`,
    );
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "fase_corrente_desde"`);
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "fase_intermediario_desde"`);

    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "fase" DROP DEFAULT`);
    await queryRunner.query(`ALTER TYPE "documents_fase_enum" RENAME TO "documents_fase_enum_old"`);
    await queryRunner.query(
      `CREATE TYPE "documents_fase_enum" AS ENUM ('CORRENTE', 'INTERMEDIARIA', 'PERMANENTE')`,
    );
    await queryRunner.query(`
      ALTER TABLE "documents"
      ALTER COLUMN "fase" TYPE "documents_fase_enum"
      USING (
        CASE "fase"::text WHEN 'INTERMEDIARIO' THEN 'INTERMEDIARIA' ELSE "fase"::text END
      )::"documents_fase_enum"
    `);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "fase" SET DEFAULT 'CORRENTE'`);
    await queryRunner.query(`DROP TYPE "documents_fase_enum_old"`);
  }

  // Volta com perda: PERMANENTE não existia e vira INTERMEDIARIO; a data de entrada na
  // corrente dos documentos já transferidos não é recuperável e assume `created_at`.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "fase" DROP DEFAULT`);
    await queryRunner.query(`ALTER TYPE "documents_fase_enum" RENAME TO "documents_fase_enum_old"`);
    await queryRunner.query(`CREATE TYPE "documents_fase_enum" AS ENUM ('CORRENTE', 'INTERMEDIARIO')`);
    await queryRunner.query(`
      ALTER TABLE "documents"
      ALTER COLUMN "fase" TYPE "documents_fase_enum"
      USING (
        CASE "fase"::text WHEN 'CORRENTE' THEN 'CORRENTE' ELSE 'INTERMEDIARIO' END
      )::"documents_fase_enum"
    `);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "fase" SET DEFAULT 'CORRENTE'`);
    await queryRunner.query(`DROP TYPE "documents_fase_enum_old"`);

    await queryRunner.query(
      `ALTER TABLE "documents" ADD COLUMN "fase_corrente_desde" DATE NOT NULL DEFAULT CURRENT_DATE`,
    );
    await queryRunner.query(`ALTER TABLE "documents" ADD COLUMN "fase_intermediario_desde" DATE`);
    await queryRunner.query(`
      UPDATE "documents"
      SET "fase_corrente_desde" = CASE
            WHEN "fase"::text = 'CORRENTE' THEN "fase_desde"
            ELSE "created_at"::date
          END,
          "fase_intermediario_desde" = CASE
            WHEN "fase"::text = 'CORRENTE' THEN NULL
            ELSE "fase_desde"
          END
    `);
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN "fase_desde"`);
  }
}
