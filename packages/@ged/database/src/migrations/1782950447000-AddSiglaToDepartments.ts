import type { MigrationInterface, QueryRunner } from 'typeorm';

// Sigla do departamento (spec #30, ticket #47): obrigatória e única, entra no código dos
// Arquivos novos ("FIN-2026-001"). Arquivos existentes mantêm o código, que pode estar
// impresso em etiquetas — esta migração não toca em "arquivos".
//
// Backfill para revisão do admin: as 3 primeiras letras do nome (sem acentos, maiúsculas).
// Colisões são desambiguadas por ordem de criação: o primeiro fica com a base ("FIN"), os
// seguintes ganham um sufixo numérico ("FIN2", "FIN3"). Como a base só tem letras, um
// sufixo nunca colide com a base de outro departamento. Nomes com menos de 2 letras caem
// em "DEP".
export class AddSiglaToDepartments1782950447000 implements MigrationInterface {
  name = 'AddSiglaToDepartments1782950447000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "departments" ADD "sigla" varchar(10)`);
    await queryRunner.query(`
      WITH bases AS (
        SELECT
          "id",
          "created_at",
          upper(left(regexp_replace(
            translate(
              "nome",
              'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
              'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
            ),
            '[^A-Za-z]', '', 'g'
          ), 3)) AS "base"
        FROM "departments"
      ),
      normalizadas AS (
        SELECT "id", "created_at",
          CASE WHEN length("base") < 2 THEN 'DEP' ELSE "base" END AS "base"
        FROM bases
      ),
      numeradas AS (
        SELECT "id", "base",
          row_number() OVER (PARTITION BY "base" ORDER BY "created_at", "id") AS "n"
        FROM normalizadas
      )
      UPDATE "departments" d
      SET "sigla" = CASE WHEN numeradas."n" = 1 THEN numeradas."base"
                         ELSE numeradas."base" || numeradas."n" END
      FROM numeradas
      WHERE d."id" = numeradas."id"
    `);
    await queryRunner.query(`ALTER TABLE "departments" ALTER COLUMN "sigla" SET NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "departments" ADD CONSTRAINT "UQ_departments_sigla" UNIQUE ("sigla")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "departments" DROP CONSTRAINT "UQ_departments_sigla"`);
    await queryRunner.query(`ALTER TABLE "departments" DROP COLUMN "sigla"`);
  }
}
