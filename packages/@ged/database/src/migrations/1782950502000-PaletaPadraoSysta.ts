import type { MigrationInterface, QueryRunner } from 'typeorm';

interface Colors {
  readonly primary: string;
  readonly secondary: string;
  readonly background: string;
}

// Valores literais de propósito: a migration registra esta troca e não pode mudar se a Paleta
// padrão de @ged/types mudar de novo.
const SYSTA: Colors = { primary: '#5b1fa6', secondary: '#e6339f', background: '#f6f1fd' };

// O Sistema e o Portal tinham fundos padrão diferentes.
const OLD_DEFAULTS: readonly (readonly [table: string, colors: Colors])[] = [
  ['appearance_settings', { primary: '#4f46e5', secondary: '#0ea5e9', background: '#0f172a' }],
  ['portal_appearances', { primary: '#4f46e5', secondary: '#0ea5e9', background: '#f8fafc' }],
];

/** Troca os defaults e só a linha cujas TRÊS cores são exatamente `from`. */
async function replaceDefaults(
  queryRunner: QueryRunner,
  table: string,
  from: Colors,
  to: Colors,
): Promise<void> {
  await queryRunner.query(`
    ALTER TABLE "${table}"
      ALTER COLUMN "primary_color"    SET DEFAULT '${to.primary}',
      ALTER COLUMN "secondary_color"  SET DEFAULT '${to.secondary}',
      ALTER COLUMN "background_color" SET DEFAULT '${to.background}'
  `);
  // lower(): a API aceita e guarda maiúsculas e minúsculas.
  await queryRunner.query(
    `UPDATE "${table}"
     SET "primary_color" = $1, "secondary_color" = $2, "background_color" = $3
     WHERE lower("primary_color") = $4
       AND lower("secondary_color") = $5
       AND lower("background_color") = $6`,
    [to.primary, to.secondary, to.background, from.primary, from.secondary, from.background],
  );
}

// Padrão novo da marca Systa (ADR 0004, spec #50, ticket #52). Uma Paleta com qualquer das
// três cores personalizada fica como está. Pode rodar de novo sem efeito.
export class PaletaPadraoSysta1782950502000 implements MigrationInterface {
  name = 'PaletaPadraoSysta1782950502000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, old] of OLD_DEFAULTS) {
      await replaceDefaults(queryRunner, table, old, SYSTA);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, old] of OLD_DEFAULTS) {
      await replaceDefaults(queryRunner, table, SYSTA, old);
    }
  }
}
