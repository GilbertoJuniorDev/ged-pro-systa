import type { MigrationInterface, QueryRunner } from 'typeorm';

// O acesso de cada departamento adicional ganha tipo (spec #79, ticket #90). Os que já existem continuam
// a permitir o que permitiam: os de Arquivo viram Edição, e os de Documento, Leitura. Um novo, sem tipo
// informado, é Leitura. Pode rodar de novo sem efeito: só preenche o que ainda não tem tipo.
const TABELAS = [
  { tabela: 'arquivo_departments', existentes: 'EDICAO' },
  { tabela: 'document_access_departments', existentes: 'LEITURA' },
] as const;

export class LeituraOuEdicao1782951090000 implements MigrationInterface {
  name = 'LeituraOuEdicao1782951090000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "tipo_de_acesso_enum" AS ENUM ('LEITURA', 'EDICAO');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    for (const { tabela, existentes } of TABELAS) {
      await queryRunner.query(`ALTER TABLE "${tabela}" ADD COLUMN IF NOT EXISTS "tipo" "tipo_de_acesso_enum"`);
      await queryRunner.query(`UPDATE "${tabela}" SET "tipo" = '${existentes}' WHERE "tipo" IS NULL`);
      await queryRunner.query(`
        ALTER TABLE "${tabela}"
          ALTER COLUMN "tipo" SET DEFAULT 'LEITURA',
          ALTER COLUMN "tipo" SET NOT NULL
      `);
    }
  }

  // Os acessos ficam; só o tipo de cada um se perde.
  async down(queryRunner: QueryRunner): Promise<void> {
    for (const { tabela } of TABELAS) {
      await queryRunner.query(`ALTER TABLE "${tabela}" DROP COLUMN IF EXISTS "tipo"`);
    }
    await queryRunner.query(`DROP TYPE IF EXISTS "tipo_de_acesso_enum"`);
  }
}
