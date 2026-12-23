import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager, MigrationInterface, QueryRunner } from 'typeorm';
import { AppearanceSetting, PortalAppearance } from '@ged/database';
import type { LogoBackground } from '@ged/types';
import { LogoStorageService } from '@/modules/appearance/logo-storage.service';
import { PortalAppearanceRepository } from '@/modules/appearance/portal-appearance.repository';
import { PortalAppearanceService } from '@/modules/appearance/portal-appearance.service';
import { SystemAppearanceRepository } from '@/modules/appearance/system-appearance.repository';
import { SystemAppearanceService } from '@/modules/appearance/system-appearance.service';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { createTestDataSource } from './test-database';

// Dois Logos por Aparência (spec #50, #74), contra Postgres e disco reais. Cada teste roda numa
// transação revertida e numa pasta própria de uploads.

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8L')]);
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');

const upload = (buffer: Buffer): Express.Multer.File =>
  ({ originalname: 'logo.png', mimetype: 'image/png', buffer, size: buffer.length }) as Express.Multer.File;

const TABELAS = [
  { table: 'appearance_settings', scope: 'system' },
  { table: 'portal_appearances', scope: 'portal' },
] as const;

describe('Dois Logos (Postgres)', () => {
  let dataSource: DataSource;
  let migration: MigrationInterface;
  let runner: QueryRunner;
  let manager: EntityManager;
  let uploadsDir: string;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const found = dataSource.migrations.find((m) => m.name === 'AddLogoEscuroToAppearance1782950524000');
    if (!found) throw new Error('Migration AddLogoEscuroToAppearance não carregada.');
    migration = found;
  });
  afterAll(async () => {
    await dataSource?.destroy();
  });
  beforeEach(async () => {
    uploadsDir = await fs.mkdtemp(join(tmpdir(), 'ged-dois-logos-'));
    runner = dataSource.createQueryRunner();
    await runner.startTransaction();
    ({ manager } = runner);
  });
  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  function serviceOf(scope: 'system' | 'portal'): SystemAppearanceService | PortalAppearanceService {
    const storage = new LogoStorageService({ get: () => uploadsDir } as unknown as ConfigService);
    const audit = { log: () => Promise.resolve() } as unknown as AuditLogsService;
    return scope === 'system'
      ? new SystemAppearanceService(
          new SystemAppearanceRepository(manager.getRepository(AppearanceSetting)),
          storage,
          audit,
        )
      : new PortalAppearanceService(
          new PortalAppearanceRepository(manager.getRepository(PortalAppearance)),
          storage,
          audit,
        );
  }

  /** O que o navegador recebe para um fundo: tipo e bytes. */
  async function served(
    service: SystemAppearanceService | PortalAppearanceService,
    background: LogoBackground,
  ): Promise<readonly [string, string] | null> {
    const file = await service.getLogoFile(background);
    if (!file) return null;
    const chunks: Buffer[] = [];
    for await (const chunk of file.stream) chunks.push(Buffer.from(chunk));
    return [file.mimeType, Buffer.concat(chunks).toString('hex')];
  }

  const png = ['image/png', PNG.toString('hex')];
  const webp = ['image/webp', WEBP.toString('hex')];

  describe.each(TABELAS)('$table', ({ table, scope }) => {
    /** A linha como estava antes desta entrega: um Logo só, sem as colunas do fundo escuro. */
    async function voltarAoFormatoAntigo(logoPath: string, mimeType: string, contents: Buffer): Promise<void> {
      await migration.down(runner);
      await fs.mkdir(join(uploadsDir, 'branding', scope), { recursive: true });
      await fs.writeFile(join(uploadsDir, 'branding', logoPath), contents);
      await runner.query(
        `UPDATE "${table}" SET "logo_path" = $1, "logo_mime_type" = $2, "logo_version" = 4,
           "primary_color" = '#16A34A', "secondary_color" = '#facc15', "background_color" = '#14532d',
           "use_default_theme" = false`,
        [logoPath, mimeType],
      );
    }

    it('should keep the customized Paleta and the version exactly as they were', async () => {
      await voltarAoFormatoAntigo(`${scope}/logo-antigo.png`, 'image/png', PNG);
      const antes = await runner.query(`SELECT * FROM "${table}"`);

      await migration.up(runner);

      const depois = await runner.query(`SELECT * FROM "${table}"`);
      expect(depois).toEqual([{ ...antes[0], logo_dark_path: null, logo_dark_mime_type: null }]);
      expect(await serviceOf(scope).getEffectiveAppearance()).toMatchObject({
        primaryColor: '#16A34A',
        secondaryColor: '#facc15',
        backgroundColor: '#14532d',
      });
    });

    it.each([
      ['PNG', 'image/png', '.png', PNG],
      ['JPEG', 'image/jpeg', '.jpg', JPEG],
    ])('should serve the single %s Logo stored before on both backgrounds', async (_n, mime, ext, bytes) => {
      await voltarAoFormatoAntigo(`${scope}/logo-antigo${ext}`, mime, bytes);
      await migration.up(runner);
      const service = serviceOf(scope);

      expect(await served(service, 'light')).toEqual([mime, bytes.toString('hex')]);
      expect(await served(service, 'dark')).toEqual([mime, bytes.toString('hex')]);
    });

    it('should change nothing when the migration runs a second time', async () => {
      await serviceOf(scope).uploadLogo('user-1', upload(WEBP), 'dark');

      await migration.up(runner);

      expect(await served(serviceOf(scope), 'dark')).toEqual(webp);
    });

    it('should keep a Logo that exists only for dark backgrounds when reverted', async () => {
      await serviceOf(scope).uploadLogo('user-1', upload(WEBP), 'dark');

      await migration.down(runner);

      const [row] = await runner.query(`SELECT "logo_path", "logo_mime_type" FROM "${table}"`);
      expect(row).toEqual({
        logo_path: expect.stringMatching(/\.webp$/),
        logo_mime_type: 'image/webp',
      });
    });

    it.each(['light', 'dark'] as const)('should use the only Logo sent (%s) on both backgrounds', async (background) => {
      const service = serviceOf(scope);
      await service.uploadLogo('user-1', upload(PNG), background);

      expect(await served(service, 'light')).toEqual(png);
      expect(await served(service, 'dark')).toEqual(png);
    });

    it('should serve each Logo on its background, and the one left on both', async () => {
      const service = serviceOf(scope);
      const { logoVersion } = await service.getSingleton();
      await service.uploadLogo('user-1', upload(PNG), 'light');
      await service.uploadLogo('user-1', upload(WEBP), 'dark');

      expect(await served(service, 'light')).toEqual(png);
      expect(await served(service, 'dark')).toEqual(webp);

      await service.deleteLogo('user-1', 'light');
      expect(await served(service, 'light')).toEqual(webp);
      expect(await served(service, 'dark')).toEqual(webp);

      await service.deleteLogo('user-1');
      expect(await served(service, 'light')).toBeNull();
      expect(await served(service, 'dark')).toBeNull();
      // O endereço do binário é imutável no navegador: toda troca precisa de versão nova.
      expect((await service.getSingleton()).logoVersion).toBe(logoVersion + 4);
    });
  });
});
