import type { MigrationInterface, QueryRunner } from 'typeorm';

// Protocolo e novos campos do Documento (spec #30, ticket #45): número de protocolo
// (AAAA/NNNNNN, sequência por ano), hash SHA-256 do Conteúdo, data do documento, origem e
// Interessado; Interessado também no Dossiê.
//
// Backfill dos documentos existentes:
// - data_documento ← created_at;
// - numero_protocolo em ordem de created_at dentro de cada ano, e protocolo_sequencias
//   começa do último número usado em cada ano;
// - hash_sha256 fica nulo aqui: a API o calcula lendo o Conteúdo do Storage
//   (HashConteudoBackfillService), pois a migração não alcança o Storage;
// - origem fica nula ("não informado") — obrigatória só em novos documentos.
export class AddProtocoloToDocuments1782950445000 implements MigrationInterface {
  name = 'AddProtocoloToDocuments1782950445000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "documents_origem_enum" AS ENUM ('NATO_DIGITAL', 'DIGITALIZADO')`,
    );
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD "numero_protocolo" varchar(11),
        ADD "hash_sha256" char(64),
        ADD "data_documento" date,
        ADD "origem" "documents_origem_enum",
        ADD "interessado_nome" varchar(200),
        ADD "interessado_documento" varchar(14)
    `);

    await queryRunner.query(`UPDATE "documents" SET "data_documento" = "created_at"::date`);
    await queryRunner.query(`
      WITH numerados AS (
        SELECT
          "id",
          EXTRACT(YEAR FROM "created_at")::int AS ano,
          ROW_NUMBER() OVER (
            PARTITION BY EXTRACT(YEAR FROM "created_at") ORDER BY "created_at", "id"
          ) AS sequencia
        FROM "documents"
      )
      UPDATE "documents" d
      SET "numero_protocolo" = n.ano || '/' || LPAD(n.sequencia::text, 6, '0')
      FROM numerados n
      WHERE d."id" = n."id"
    `);

    // Uma linha por ano; o INSERT ... ON CONFLICT DO UPDATE da API trava a linha do ano
    // até o commit, então protocolos simultâneos nunca recebem o mesmo número.
    await queryRunner.query(`
      CREATE TABLE "protocolo_sequencias" (
        "ano"              int PRIMARY KEY,
        "ultima_sequencia" int NOT NULL CHECK ("ultima_sequencia" > 0)
      )
    `);
    await queryRunner.query(`
      INSERT INTO "protocolo_sequencias" ("ano", "ultima_sequencia")
      SELECT EXTRACT(YEAR FROM "created_at")::int, COUNT(*)
      FROM "documents"
      GROUP BY 1
    `);

    await queryRunner.query(`
      ALTER TABLE "documents"
        ALTER COLUMN "data_documento" SET NOT NULL,
        ALTER COLUMN "numero_protocolo" SET NOT NULL,
        ADD CONSTRAINT "UQ_documents_numero_protocolo" UNIQUE ("numero_protocolo")
    `);

    await queryRunner.query(`
      ALTER TABLE "dossies"
        ADD "interessado_nome" varchar(200),
        ADD "interessado_documento" varchar(14)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "dossies" DROP COLUMN "interessado_documento", DROP COLUMN "interessado_nome"
    `);
    await queryRunner.query(`DROP TABLE "protocolo_sequencias"`);
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP CONSTRAINT "UQ_documents_numero_protocolo",
        DROP COLUMN "interessado_documento",
        DROP COLUMN "interessado_nome",
        DROP COLUMN "origem",
        DROP COLUMN "data_documento",
        DROP COLUMN "hash_sha256",
        DROP COLUMN "numero_protocolo"
    `);
    await queryRunner.query(`DROP TYPE "documents_origem_enum"`);
  }
}
