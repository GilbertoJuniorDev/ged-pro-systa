import type { MigrationInterface, QueryRunner } from 'typeorm';

// Tipo documental (spec #30, ticket #46): lista controlada mantida pelo administrador,
// referenciada pelo Documento. Documentos existentes ficam sem tipo ("não informado") —
// obrigatório só em novos documentos (validado na API).
export class CreateTiposDocumentais1782950446000 implements MigrationInterface {
  name = 'CreateTiposDocumentais1782950446000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "tipos_documentais" (
        "id"         uuid NOT NULL DEFAULT gen_random_uuid(),
        "nome"       varchar(100) NOT NULL,
        "descricao"  varchar(255),
        "is_active"  boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tipos_documentais" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_tipos_documentais_nome" ON "tipos_documentais" (LOWER("nome"))`,
    );
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD "tipo_documental_id" uuid,
        ADD CONSTRAINT "FK_documents_tipo_documental"
          FOREIGN KEY ("tipo_documental_id") REFERENCES "tipos_documentais"("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_documents_tipo_documental_id" ON "documents" ("tipo_documental_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_documents_tipo_documental_id"`);
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP CONSTRAINT "FK_documents_tipo_documental",
        DROP COLUMN "tipo_documental_id"
    `);
    await queryRunner.query(`DROP TABLE "tipos_documentais"`);
  }
}
