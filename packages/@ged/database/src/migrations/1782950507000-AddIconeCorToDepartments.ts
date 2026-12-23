import type { MigrationInterface, QueryRunner } from 'typeorm';

// Ícone e cor de destaque do departamento (spec #50, ticket #57): opcionais. Os existentes ficam
// sem escolha, com ícone e cor neutros. A lista de valores aceitos é da API (@ged/types), sem
// CHECK aqui, para poder crescer sem migration. Pode rodar de novo sem efeito.
export class AddIconeCorToDepartments1782950507000 implements MigrationInterface {
  name = 'AddIconeCorToDepartments1782950507000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "departments"
        ADD COLUMN IF NOT EXISTS "icone" varchar(30),
        ADD COLUMN IF NOT EXISTS "cor" varchar(20)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "departments"
        DROP COLUMN IF EXISTS "cor",
        DROP COLUMN IF EXISTS "icone"
    `);
  }
}
