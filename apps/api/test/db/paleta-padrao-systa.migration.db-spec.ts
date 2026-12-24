import type { DataSource, MigrationInterface, QueryRunner } from 'typeorm';
import { AppearanceSetting, PortalAppearance } from '@ged/database';
import { DEFAULT_PALETTE } from '@ged/types';
import { createTestDataSource } from './test-database';

// Migração de cores (spec #50, #52) contra Postgres real. Cada teste roda numa transação
// revertida; as colunas e as linhas únicas das duas tabelas já existem pelas migrations.

type Colors = readonly [primary: string, secondary: string, background: string];

const SYSTA: Colors = ['#5b1fa6', '#e6339f', '#f6f1fd'];

const TABLES = [
  { table: 'appearance_settings', entity: AppearanceSetting, old: ['#4f46e5', '#0ea5e9', '#0f172a'] },
  { table: 'portal_appearances', entity: PortalAppearance, old: ['#4f46e5', '#0ea5e9', '#f8fafc'] },
] as const;

describe('PaletaPadraoSysta', () => {
  let migration: MigrationInterface;
  let dataSource: DataSource;
  let runner: QueryRunner;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const found = dataSource.migrations.find((m) => m.name === 'PaletaPadraoSysta1782950502000');
    if (!found) throw new Error('Migration PaletaPadraoSysta não carregada.');
    migration = found;
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    runner = dataSource.createQueryRunner();
    await runner.startTransaction();
  });

  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });

  async function save(table: string, colors: Colors): Promise<void> {
    await runner.query(
      `UPDATE "${table}" SET "primary_color" = $1, "secondary_color" = $2, "background_color" = $3`,
      [...colors],
    );
  }

  async function read(table: string): Promise<string[][]> {
    const rows: Record<string, string>[] = await runner.query(
      `SELECT "primary_color", "secondary_color", "background_color" FROM "${table}"`,
    );
    return rows.map((row) => Object.values(row));
  }

  describe.each(TABLES)('$table', ({ table, entity, old }) => {
    it('should switch to the Systa colors when the three old defaults are intact', async () => {
      await save(table, old);

      await migration.up(runner);

      expect(await read(table)).toEqual([SYSTA]);
    });

    it('should treat upper case colors as the old defaults', async () => {
      await save(table, [old[0].toUpperCase(), old[1].toUpperCase(), old[2].toUpperCase()]);

      await migration.up(runner);

      expect(await read(table)).toEqual([SYSTA]);
    });

    it('should keep a fully customized Paleta', async () => {
      await save(table, ['#16a34a', '#facc15', '#14532d']);

      await migration.up(runner);

      expect(await read(table)).toEqual([['#16a34a', '#facc15', '#14532d']]);
    });

    it.each([0, 1, 2])('should keep a Paleta when only color %i was customized', async (index) => {
      const partial: [string, string, string] = [...old];
      partial[index] = '#16a34a';
      await save(table, partial);

      await migration.up(runner);

      expect(await read(table)).toEqual([partial]);
    });

    it('should change nothing when it runs a second time', async () => {
      await save(table, old);

      await migration.up(runner);
      await migration.up(runner);

      expect(await read(table)).toEqual([SYSTA]);
    });

    it('should leave the column defaults equal to the shared default Paleta', async () => {
      await runner.query(`DELETE FROM "${table}"`);
      await runner.query(`INSERT INTO "${table}" DEFAULT VALUES`);

      expect(await read(table)).toEqual([Object.values(DEFAULT_PALETTE)]);

      const entityDefaults = ['primaryColor', 'secondaryColor', 'backgroundColor'].map(
        (name) => dataSource.getMetadata(entity).findColumnWithPropertyName(name)?.default,
      );
      expect(entityDefaults).toEqual([...SYSTA]);
    });

    it('should restore the old defaults when reverted', async () => {
      await save(table, SYSTA);

      await migration.down(runner);

      expect(await read(table)).toEqual([[...old]]);
    });
  });
});
