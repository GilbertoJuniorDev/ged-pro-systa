import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['appearance_settings', 'portal_appearances'] as const;

// Logo para fundo escuro (spec #50, ticket #74). O Logo que já existe fica onde está, como o de
// fundo claro, e a API o usa nos dois fundos enquanto não houver outro: nenhuma linha muda.
// Pode rodar de novo sem efeito.
export class AddLogoEscuroToAppearance1782950524000 implements MigrationInterface {
  name = 'AddLogoEscuroToAppearance1782950524000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          ADD COLUMN IF NOT EXISTS "logo_dark_path" varchar,
          ADD COLUMN IF NOT EXISTS "logo_dark_mime_type" varchar
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      // Quem só enviou o de fundo escuro continua com Logo.
      await queryRunner.query(`
        UPDATE "${table}"
        SET "logo_path" = "logo_dark_path", "logo_mime_type" = "logo_dark_mime_type"
        WHERE "logo_path" IS NULL AND "logo_dark_path" IS NOT NULL
      `);
      await queryRunner.query(`
        ALTER TABLE "${table}"
          DROP COLUMN IF EXISTS "logo_dark_mime_type",
          DROP COLUMN IF EXISTS "logo_dark_path"
      `);
    }
  }
}
