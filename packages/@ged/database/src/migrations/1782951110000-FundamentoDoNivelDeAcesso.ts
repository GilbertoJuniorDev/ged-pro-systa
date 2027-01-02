import type { MigrationInterface, QueryRunner } from 'typeorm';

// O Fundamento do Nível de acesso de um Documento (docs/specs/protocolo-em-lote.md). Os existentes ficam
// sem ele. Pode rodar de novo sem efeito.
export class FundamentoDoNivelDeAcesso1782951110000 implements MigrationInterface {
  name = 'FundamentoDoNivelDeAcesso1782951110000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "fundamento" VARCHAR(40)`);
    await queryRunner.query(`ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "fundamento_texto" VARCHAR(200)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN IF EXISTS "fundamento_texto"`);
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN IF EXISTS "fundamento"`);
  }
}
