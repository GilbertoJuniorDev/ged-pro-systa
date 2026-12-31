import type { MigrationInterface, QueryRunner } from 'typeorm';

// CPF opcional e retirada de data de nascimento e sexo (spec #79, ticket #81, US-07). Apaga os dados
// das duas colunas e NÃO TEM VOLTA. CPF vazio vira nulo, para que várias pessoas possam ficar sem
// ele; os demais continuam como foram gravados. Pode rodar de novo sem efeito.
export class CpfOpcional1782951081000 implements MigrationInterface {
  name = 'CpfOpcional1782951081000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "physical_persons" ALTER COLUMN "cpf" DROP NOT NULL`);
    await queryRunner.query(`UPDATE "physical_persons" SET "cpf" = NULL WHERE BTRIM("cpf") = ''`);
    await queryRunner.query(`
      ALTER TABLE "physical_persons"
        DROP COLUMN IF EXISTS "data_nascimento",
        DROP COLUMN IF EXISTS "sexo"
    `);
    await queryRunner.query(`DROP TYPE IF EXISTS "pessoa_fisicas_sexo_enum"`);
  }

  // Os dados apagados não voltam: as colunas são recriadas vazias, e quem ficou sem CPF segue sem.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "pessoa_fisicas_sexo_enum" AS ENUM ('M', 'F', 'O');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(`
      ALTER TABLE "physical_persons"
        ADD COLUMN IF NOT EXISTS "data_nascimento" DATE,
        ADD COLUMN IF NOT EXISTS "sexo" "pessoa_fisicas_sexo_enum"
    `);
  }
}
