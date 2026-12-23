import type { MigrationInterface, QueryRunner } from 'typeorm';

// Desde quando um Documento está sem Classe, se já teve uma (spec #50, ticket #70): a fila
// Classificar documentos mostra há quantos dias. Nula nos existentes, para os quais vale a data
// em que foram protocolados. Pode rodar de novo sem efeito.
export class AddSemClasseDesdeToDocuments1782950520000 implements MigrationInterface {
  name = 'AddSemClasseDesdeToDocuments1782950520000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "sem_classe_desde" date`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "documents" DROP COLUMN IF EXISTS "sem_classe_desde"`);
  }
}
