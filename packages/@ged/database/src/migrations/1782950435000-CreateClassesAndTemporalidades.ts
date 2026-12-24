import type { MigrationInterface, QueryRunner } from 'typeorm';

// Expand do refactor série → Classe (ADR 0003). Cria o Plano de Classificação (`classes`),
// a restrição por departamento e a Temporalidade versionada, e migra cada série documental
// para uma Classe com Temporalidade versão 1. `document_series` e `serie_id` continuam
// existindo e em uso até o contract.
export class CreateClassesAndTemporalidades1782950435000 implements MigrationInterface {
  name = 'CreateClassesAndTemporalidades1782950435000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "temporalidades_unidade_enum" AS ENUM ('MESES', 'ANOS');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "temporalidades_evento_inicio_enum" AS ENUM ('ENCERRAMENTO_DOSSIE', 'DATA_DOCUMENTO');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "temporalidades_destinacao_enum" AS ENUM ('GUARDA_PERMANENTE', 'ELIMINACAO');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "classes" (
        "id"             UUID      NOT NULL DEFAULT gen_random_uuid(),
        "codigo"         VARCHAR   NOT NULL,
        "nome"           VARCHAR   NOT NULL,
        "descricao"      VARCHAR,
        "is_active"      BOOLEAN   NOT NULL DEFAULT true,
        "classe_mae_id"  UUID,
        "created_at"     TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at"     TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_classes_id"            PRIMARY KEY ("id"),
        CONSTRAINT "UQ_classes_codigo"        UNIQUE ("codigo"),
        CONSTRAINT "FK_classes_classe_mae_id" FOREIGN KEY ("classe_mae_id")
          REFERENCES "classes" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_classes_classe_mae_id" ON "classes" ("classe_mae_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "classe_departments" (
        "id"              UUID      NOT NULL DEFAULT gen_random_uuid(),
        "classe_id"       UUID      NOT NULL,
        "departamento_id" UUID      NOT NULL,
        "created_at"      TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_classe_departments_id"                  PRIMARY KEY ("id"),
        CONSTRAINT "UQ_classe_departments_classe_departamento" UNIQUE ("classe_id", "departamento_id"),
        CONSTRAINT "FK_classe_departments_classe_id"           FOREIGN KEY ("classe_id")
          REFERENCES "classes" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_classe_departments_departamento_id"     FOREIGN KEY ("departamento_id")
          REFERENCES "departments" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "temporalidades" (
        "id"                  UUID                                NOT NULL DEFAULT gen_random_uuid(),
        "classe_id"           UUID                                NOT NULL,
        "versao"              INTEGER                             NOT NULL,
        "prazo_corrente"      INTEGER                             NOT NULL,
        "prazo_intermediario" INTEGER                             NOT NULL,
        "unidade"             "temporalidades_unidade_enum"       NOT NULL,
        "evento_inicio"       "temporalidades_evento_inicio_enum" NOT NULL,
        "destinacao"          "temporalidades_destinacao_enum"    NOT NULL,
        "base_legal"          TEXT,
        "observacao"          TEXT,
        "vigente_desde"       DATE                                NOT NULL,
        "criado_por"          UUID,
        "created_at"          TIMESTAMP                           NOT NULL DEFAULT now(),
        CONSTRAINT "PK_temporalidades_id"            PRIMARY KEY ("id"),
        CONSTRAINT "UQ_temporalidades_classe_versao" UNIQUE ("classe_id", "versao"),
        CONSTRAINT "CHK_temporalidades_versao"       CHECK ("versao" >= 1),
        CONSTRAINT "CHK_temporalidades_prazos"       CHECK ("prazo_corrente" >= 0 AND "prazo_intermediario" >= 0),
        CONSTRAINT "FK_temporalidades_classe_id"     FOREIGN KEY ("classe_id")
          REFERENCES "classes" ("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_temporalidades_criado_por"    FOREIGN KEY ("criado_por")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "dossies"
        ADD COLUMN IF NOT EXISTS "classe_id"        UUID,
        ADD COLUMN IF NOT EXISTS "temporalidade_id" UUID,
        ADD CONSTRAINT "FK_dossies_classe_id" FOREIGN KEY ("classe_id")
          REFERENCES "classes" ("id") ON DELETE RESTRICT,
        ADD CONSTRAINT "FK_dossies_temporalidade_id" FOREIGN KEY ("temporalidade_id")
          REFERENCES "temporalidades" ("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD COLUMN IF NOT EXISTS "classe_id"        UUID,
        ADD COLUMN IF NOT EXISTS "temporalidade_id" UUID,
        ADD CONSTRAINT "FK_documents_classe_id" FOREIGN KEY ("classe_id")
          REFERENCES "classes" ("id") ON DELETE RESTRICT,
        ADD CONSTRAINT "FK_documents_temporalidade_id" FOREIGN KEY ("temporalidade_id")
          REFERENCES "temporalidades" ("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_dossies_classe_id" ON "dossies" ("classe_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_documents_classe_id" ON "documents" ("classe_id")`);

    // ── Dados: série → Classe + Temporalidade v1 ─────────────────────────────
    // A Classe reaproveita o id da série, o que torna o mapeamento direto. O código da série
    // era único só por departamento; no plano único, códigos repetidos recebem sufixo com o
    // início do id para revisão do administrador.
    await queryRunner.query(`
      INSERT INTO "classes" ("id", "codigo", "nome", "descricao", "is_active", "created_at", "updated_at")
      SELECT
        s."id",
        CASE WHEN s."rn" = 1 THEN s."codigo" ELSE s."codigo" || '-' || left(s."id"::text, 8) END,
        s."nome", s."descricao", s."is_active", s."created_at", s."updated_at"
      FROM (
        SELECT ds.*, row_number() OVER (PARTITION BY ds."codigo" ORDER BY ds."created_at", ds."id") AS "rn"
        FROM "document_series" ds
      ) s
      ON CONFLICT ("id") DO NOTHING
    `);
    await queryRunner.query(`
      UPDATE "classes" c
      SET "classe_mae_id" = ds."serie_pai_id"
      FROM "document_series" ds
      WHERE ds."id" = c."id" AND ds."serie_pai_id" IS NOT NULL
    `);
    await queryRunner.query(`
      INSERT INTO "classe_departments" ("classe_id", "departamento_id")
      SELECT ds."id", ds."departamento_id" FROM "document_series" ds
      ON CONFLICT ("classe_id", "departamento_id") DO NOTHING
    `);
    // A série contava o prazo a partir da entrada do documento na fase, por isso
    // DATA_DOCUMENTO. Toda série ganha v1 (inclusive as que viram Classe mãe), para que
    // nenhum documento já vinculado perca seus prazos.
    await queryRunner.query(`
      INSERT INTO "temporalidades" (
        "classe_id", "versao", "prazo_corrente", "prazo_intermediario", "unidade",
        "evento_inicio", "destinacao", "base_legal", "observacao", "vigente_desde"
      )
      SELECT
        ds."id", 1, ds."prazo_corrente_meses", ds."prazo_intermediario_meses", 'MESES',
        'DATA_DOCUMENTO', ds."destinacao_final"::text::"temporalidades_destinacao_enum",
        ds."base_legal", NULL, ds."created_at"::date
      FROM "document_series" ds
      ON CONFLICT ("classe_id", "versao") DO NOTHING
    `);

    // Documento: classe_id só para avulso (em Dossiê vale a Classe do Dossiê);
    // referência à versão aplicada para todo documento com série.
    await queryRunner.query(`
      UPDATE "documents" d
      SET
        "classe_id" = CASE WHEN d."dossie_id" IS NULL THEN d."serie_id" ELSE NULL END,
        "temporalidade_id" = t."id"
      FROM "temporalidades" t
      WHERE d."serie_id" IS NOT NULL AND t."classe_id" = d."serie_id" AND t."versao" = 1
    `);

    // Dossiê não tinha série: herda a série mais frequente entre seus documentos.
    await queryRunner.query(`
      UPDATE "dossies" dz
      SET "classe_id" = m."serie_id", "temporalidade_id" = t."id"
      FROM (
        SELECT DISTINCT ON (d."dossie_id") d."dossie_id", d."serie_id"
        FROM "documents" d
        WHERE d."dossie_id" IS NOT NULL AND d."serie_id" IS NOT NULL
        GROUP BY d."dossie_id", d."serie_id"
        ORDER BY d."dossie_id", count(*) DESC, d."serie_id"
      ) m
      JOIN "temporalidades" t ON t."classe_id" = m."serie_id" AND t."versao" = 1
      WHERE dz."id" = m."dossie_id"
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_documents_classe_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_dossies_classe_id"`);
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP CONSTRAINT IF EXISTS "FK_documents_temporalidade_id",
        DROP CONSTRAINT IF EXISTS "FK_documents_classe_id",
        DROP COLUMN IF EXISTS "temporalidade_id",
        DROP COLUMN IF EXISTS "classe_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "dossies"
        DROP CONSTRAINT IF EXISTS "FK_dossies_temporalidade_id",
        DROP CONSTRAINT IF EXISTS "FK_dossies_classe_id",
        DROP COLUMN IF EXISTS "temporalidade_id",
        DROP COLUMN IF EXISTS "classe_id"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "temporalidades"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "classe_departments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "classes"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "temporalidades_destinacao_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "temporalidades_evento_inicio_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "temporalidades_unidade_enum"`);
  }
}
