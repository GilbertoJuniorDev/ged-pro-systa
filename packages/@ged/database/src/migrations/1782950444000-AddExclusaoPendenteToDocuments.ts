import type { MigrationInterface, QueryRunner } from 'typeorm';

// Exclusão pendente (spec #30, ticket #44): no GED, o pedido de exclusão de um documento
// protocolado por erro fica no próprio Documento até outro usuário aprovar (→ Lixeira) ou
// recusar, ou até ser cancelado pela restauração. O histórico fica na auditoria.
// exclusao_solicitada_por fica nulo se o usuário sair.
export class AddExclusaoPendenteToDocuments1782950444000 implements MigrationInterface {
  name = 'AddExclusaoPendenteToDocuments1782950444000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD "exclusao_solicitada_em" timestamptz,
        ADD "exclusao_solicitada_por" uuid,
        ADD "motivo_exclusao_solicitada" varchar(500)
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD CONSTRAINT "FK_documents_exclusao_solicitada_por"
        FOREIGN KEY ("exclusao_solicitada_por") REFERENCES "users"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "documents"
        ADD CONSTRAINT "CHK_documents_exclusao_pendente_motivo"
        CHECK ("exclusao_solicitada_em" IS NULL OR "motivo_exclusao_solicitada" IS NOT NULL)
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_documents_exclusao_solicitada_em" ON "documents" ("exclusao_solicitada_em") WHERE "exclusao_solicitada_em" IS NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_documents_exclusao_solicitada_em"`);
    await queryRunner.query(
      `ALTER TABLE "documents" DROP CONSTRAINT "CHK_documents_exclusao_pendente_motivo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "documents" DROP CONSTRAINT "FK_documents_exclusao_solicitada_por"`,
    );
    await queryRunner.query(`
      ALTER TABLE "documents"
        DROP COLUMN "motivo_exclusao_solicitada",
        DROP COLUMN "exclusao_solicitada_por",
        DROP COLUMN "exclusao_solicitada_em"
    `);
  }
}
