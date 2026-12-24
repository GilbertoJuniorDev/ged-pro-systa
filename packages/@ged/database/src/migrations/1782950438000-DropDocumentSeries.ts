import type { MigrationInterface, QueryRunner } from 'typeorm';

const SUBTITULO_ANTIGO =
  'Consulte e baixe documentos disponibilizados publicamente. Busque por nome, filtre por série e acesse o conteúdo em poucos cliques.';
const SUBTITULO_NOVO =
  'Consulte e baixe documentos disponibilizados publicamente. Busque por nome, filtre por classe e acesse o conteúdo em poucos cliques.';

// Contract do refactor série → Classe (ADR 0003). A migração 1782950435000 já copiou cada
// série para uma Classe (mesmo id) com Temporalidade v1 e preencheu classe_id/temporalidade_id
// dos documentos e dossiês; aqui a série documental deixa de existir.
export class DropDocumentSeries1782950438000 implements MigrationInterface {
  name = 'DropDocumentSeries1782950438000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP CONSTRAINT IF EXISTS "FK_documents_serie_id",
        DROP COLUMN IF EXISTS "serie_id"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "document_series"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "document_series_destinacao_final_enum"`);

    // O portal passa a filtrar por Classe: o subtítulo padrão acompanha. Só troca o texto de
    // quem ainda usa o padrão — subtítulo personalizado fica como está.
    await this.trocarSubtituloPadrao(queryRunner, SUBTITULO_ANTIGO, SUBTITULO_NOVO);
  }

  private async trocarSubtituloPadrao(queryRunner: QueryRunner, de: string, para: string): Promise<void> {
    await queryRunner.query(`ALTER TABLE "portal_appearances" ALTER COLUMN "hero_subtitle" SET DEFAULT '${para}'`);
    await queryRunner.query(`UPDATE "portal_appearances" SET "hero_subtitle" = $1 WHERE "hero_subtitle" = $2`, [
      para,
      de,
    ]);
  }

  // Recria só a estrutura: as séries não voltam (a fonte de verdade passou a ser a Classe),
  // então serie_id fica nulo em todos os documentos.
  async down(queryRunner: QueryRunner): Promise<void> {
    await this.trocarSubtituloPadrao(queryRunner, SUBTITULO_NOVO, SUBTITULO_ANTIGO);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "document_series_destinacao_final_enum" AS ENUM ('GUARDA_PERMANENTE', 'ELIMINACAO');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "document_series" (
        "id"                         UUID                                     NOT NULL DEFAULT gen_random_uuid(),
        "codigo"                     VARCHAR                                  NOT NULL,
        "nome"                       VARCHAR                                  NOT NULL,
        "descricao"                  VARCHAR,
        "prazo_corrente_meses"       INTEGER                                  NOT NULL,
        "prazo_intermediario_meses"  INTEGER                                  NOT NULL,
        "destinacao_final"           "document_series_destinacao_final_enum" NOT NULL,
        "base_legal"                 TEXT,
        "is_active"                  BOOLEAN                                  NOT NULL DEFAULT true,
        "departamento_id"            UUID                                     NOT NULL,
        "serie_pai_id"               UUID,
        "created_at"                 TIMESTAMP                                NOT NULL DEFAULT now(),
        "updated_at"                 TIMESTAMP                                NOT NULL DEFAULT now(),
        CONSTRAINT "PK_document_series_id"                  PRIMARY KEY ("id"),
        CONSTRAINT "UQ_document_series_departamento_codigo" UNIQUE ("departamento_id", "codigo"),
        CONSTRAINT "FK_document_series_departamento_id"     FOREIGN KEY ("departamento_id")
          REFERENCES "departments" ("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_document_series_serie_pai_id"        FOREIGN KEY ("serie_pai_id")
          REFERENCES "document_series" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD COLUMN IF NOT EXISTS "serie_id" UUID,
        ADD CONSTRAINT "FK_documents_serie_id" FOREIGN KEY ("serie_id")
          REFERENCES "document_series" ("id") ON DELETE RESTRICT
    `);
  }
}
