import type { MigrationInterface, QueryRunner } from 'typeorm';

// Nível de acesso (spec #30): a coluna `confidencialidade` vira `nivel_acesso` e o valor
// CONFIDENCIAL vira SIGILOSO. Documentos Confidenciais passam a Sigilosos — o nível
// mais restritivo é preservado, nenhum acesso é aberto sem decisão.
export class RenameConfidencialidadeToNivelAcesso1782950433000 implements MigrationInterface {
  name = 'RenameConfidencialidadeToNivelAcesso1782950433000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" RENAME COLUMN "confidencialidade" TO "nivel_acesso"`);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "nivel_acesso" DROP DEFAULT`);
    await queryRunner.query(`ALTER TYPE "documents_confidencialidade_enum" RENAME TO "documents_confidencialidade_enum_old"`);
    await queryRunner.query(`CREATE TYPE "documents_nivel_acesso_enum" AS ENUM ('PUBLICO', 'RESTRITO', 'SIGILOSO')`);
    await queryRunner.query(`
      ALTER TABLE "documents"
      ALTER COLUMN "nivel_acesso" TYPE "documents_nivel_acesso_enum"
      USING (
        CASE "nivel_acesso"::text WHEN 'CONFIDENCIAL' THEN 'SIGILOSO' ELSE "nivel_acesso"::text END
      )::"documents_nivel_acesso_enum"
    `);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "nivel_acesso" SET DEFAULT 'RESTRITO'`);
    await queryRunner.query(`DROP TYPE "documents_confidencialidade_enum_old"`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "nivel_acesso" DROP DEFAULT`);
    await queryRunner.query(`ALTER TYPE "documents_nivel_acesso_enum" RENAME TO "documents_nivel_acesso_enum_old"`);
    await queryRunner.query(`CREATE TYPE "documents_confidencialidade_enum" AS ENUM ('PUBLICO', 'RESTRITO', 'CONFIDENCIAL')`);
    await queryRunner.query(`
      ALTER TABLE "documents"
      ALTER COLUMN "nivel_acesso" TYPE "documents_confidencialidade_enum"
      USING (
        CASE "nivel_acesso"::text WHEN 'SIGILOSO' THEN 'CONFIDENCIAL' ELSE "nivel_acesso"::text END
      )::"documents_confidencialidade_enum"
    `);
    await queryRunner.query(`ALTER TABLE "documents" ALTER COLUMN "nivel_acesso" SET DEFAULT 'RESTRITO'`);
    await queryRunner.query(`DROP TYPE "documents_nivel_acesso_enum_old"`);
    await queryRunner.query(`ALTER TABLE "documents" RENAME COLUMN "nivel_acesso" TO "confidencialidade"`);
  }
}
