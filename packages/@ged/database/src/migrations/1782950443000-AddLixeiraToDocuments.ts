import type { MigrationInterface, QueryRunner } from 'typeorm';

// Lixeira (spec #30, ticket #43): Documento excluído guarda quando, por quem e por quê.
// excluido_em preenchido = na Lixeira (fora de listas, busca, dashboard e portal); a purga
// diária apaga de vez os que passaram de 30 dias. excluido_por fica nulo se o usuário sair.
export class AddLixeiraToDocuments1782950443000 implements MigrationInterface {
  name = 'AddLixeiraToDocuments1782950443000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD "excluido_em" timestamptz,
        ADD "motivo_exclusao" varchar(500),
        ADD "excluido_por" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD CONSTRAINT "FK_documents_excluido_por"
        FOREIGN KEY ("excluido_por") REFERENCES "users"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD CONSTRAINT "CHK_documents_lixeira_motivo"
        CHECK ("excluido_em" IS NULL OR "motivo_exclusao" IS NOT NULL)
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_documents_excluido_em" ON "documents" ("excluido_em") WHERE "excluido_em" IS NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_documents_excluido_em"`);
    await queryRunner.query(
      `ALTER TABLE "documents" DROP CONSTRAINT "CHK_documents_lixeira_motivo"`,
    );
    await queryRunner.query(`ALTER TABLE "documents" DROP CONSTRAINT "FK_documents_excluido_por"`);
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP COLUMN "excluido_por",
        DROP COLUMN "motivo_exclusao",
        DROP COLUMN "excluido_em"
    `);
  }
}
