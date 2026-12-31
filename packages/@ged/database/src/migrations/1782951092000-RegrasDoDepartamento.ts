import type { MigrationInterface, QueryRunner } from 'typeorm';

interface Vinculo {
  readonly tabela: string;
  readonly constraint: string;
}

/** Os vínculos que a remoção de um departamento apagava junto. */
const VINCULOS: readonly Vinculo[] = [
  { tabela: 'user_departments', constraint: 'FK_user_departments_departamento_id' },
  { tabela: 'document_access_departments', constraint: 'FK_document_access_departments_dept_id' },
  { tabela: 'arquivo_departments', constraint: 'FK_arquivo_departments_departamento_id' },
  { tabela: 'classe_departments', constraint: 'FK_classe_departments_departamento_id' },
];

async function aoRemoverODepartamento(queryRunner: QueryRunner, regra: 'RESTRICT' | 'CASCADE'): Promise<void> {
  for (const { tabela, constraint } of VINCULOS) {
    await queryRunner.query(`ALTER TABLE "${tabela}" DROP CONSTRAINT IF EXISTS "${constraint}"`);
    await queryRunner.query(`
      ALTER TABLE "${tabela}" ADD CONSTRAINT "${constraint}" FOREIGN KEY ("departamento_id")
        REFERENCES "departments" ("id") ON DELETE ${regra}
    `);
  }
}

// Regras do departamento (spec #79, ticket #92): o banco recusa a remoção de um departamento em uso,
// qualquer que seja o uso, e o departamento ganha um Responsável, que é só uma indicação.
export class RegrasDoDepartamento1782951092000 implements MigrationInterface {
  name = 'RegrasDoDepartamento1782951092000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await aoRemoverODepartamento(queryRunner, 'RESTRICT');
    await queryRunner.query(`ALTER TABLE "departments" ADD COLUMN IF NOT EXISTS "responsavel_id" uuid`);
    await queryRunner.query(`ALTER TABLE "departments" DROP CONSTRAINT IF EXISTS "FK_departments_responsavel_id"`);
    await queryRunner.query(`
      ALTER TABLE "departments" ADD CONSTRAINT "FK_departments_responsavel_id" FOREIGN KEY ("responsavel_id")
        REFERENCES "users" ("id") ON DELETE SET NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "departments" DROP COLUMN IF EXISTS "responsavel_id"`);
    await aoRemoverODepartamento(queryRunner, 'CASCADE');
  }
}
