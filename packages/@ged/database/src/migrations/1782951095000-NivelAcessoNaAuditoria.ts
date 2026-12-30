import type { MigrationInterface, QueryRunner } from 'typeorm';

// O Nível de acesso do Documento em cada registro da Auditoria (spec #79, ticket #95). Os registros que já
// existem não mudam: ficam sem ele. O índice serve a buscar os registros de um Documento. Pode rodar de novo
// sem efeito.
export class NivelAcessoNaAuditoria1782951095000 implements MigrationInterface {
  name = 'NivelAcessoNaAuditoria1782951095000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "nivel_acesso" VARCHAR(20)`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_logs_entidade_id" ON "audit_logs" ("entidade_id")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_audit_logs_entidade_id"`);
    await queryRunner.query(`ALTER TABLE "audit_logs" DROP COLUMN IF EXISTS "nivel_acesso"`);
  }
}
