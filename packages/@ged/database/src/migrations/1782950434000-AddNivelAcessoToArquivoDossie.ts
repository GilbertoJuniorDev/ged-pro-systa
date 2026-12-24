import type { MigrationInterface, QueryRunner } from 'typeorm';

// Nível de acesso em Arquivo e Dossiê (spec #30, ticket #34). Padrão Restrito.
// Invariante: um item contido nunca é menos restrito que quem o contém. Para não quebrá-la
// nos dados existentes sem mexer no acesso de nenhum documento, o contêiner que já guarda
// conteúdo Público nasce Público (o mínimo possível de seus filhos) em vez de Restrito.
export class AddNivelAcessoToArquivoDossie1782950434000 implements MigrationInterface {
  name = 'AddNivelAcessoToArquivoDossie1782950434000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "dossies_nivel_acesso_enum" AS ENUM ('PUBLICO', 'RESTRITO', 'SIGILOSO')`);
    await queryRunner.query(
      `ALTER TABLE "dossies" ADD "nivel_acesso" "dossies_nivel_acesso_enum" NOT NULL DEFAULT 'RESTRITO'`,
    );
    await queryRunner.query(`CREATE TYPE "arquivos_nivel_acesso_enum" AS ENUM ('PUBLICO', 'RESTRITO', 'SIGILOSO')`);
    await queryRunner.query(
      `ALTER TABLE "arquivos" ADD "nivel_acesso" "arquivos_nivel_acesso_enum" NOT NULL DEFAULT 'RESTRITO'`,
    );
    await queryRunner.query(`
      UPDATE "dossies" d SET "nivel_acesso" = 'PUBLICO'
      WHERE EXISTS (
        SELECT 1 FROM "documents" doc WHERE doc."dossie_id" = d."id" AND doc."nivel_acesso" = 'PUBLICO'
      )
    `);
    await queryRunner.query(`
      UPDATE "arquivos" a SET "nivel_acesso" = 'PUBLICO'
      WHERE EXISTS (
        SELECT 1 FROM "dossies" d WHERE d."arquivo_id" = a."id" AND d."nivel_acesso" = 'PUBLICO'
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "nivel_acesso"`);
    await queryRunner.query(`DROP TYPE "arquivos_nivel_acesso_enum"`);
    await queryRunner.query(`ALTER TABLE "dossies" DROP COLUMN "nivel_acesso"`);
    await queryRunner.query(`DROP TYPE "dossies_nivel_acesso_enum"`);
  }
}
