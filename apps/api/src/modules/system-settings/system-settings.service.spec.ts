import { Test, type TestingModule } from '@nestjs/testing';
import { SYSTEM_SETTING_KEYS, SystemSettingsService } from './system-settings.service';
import { SystemSettingsRepository } from './system-settings.repository';
import type { SystemSetting } from '@ged/database';

const CHAVE = SYSTEM_SETTING_KEYS.ERROR_ALERT_EMAIL;

const makeSetting = (value: string | null): SystemSetting =>
  ({ key: CHAVE, value, description: null, updatedAt: new Date() } as SystemSetting);

describe('SystemSettingsService', () => {
  let service: SystemSettingsService;
  let repo: jest.Mocked<SystemSettingsRepository>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SystemSettingsService,
        {
          provide: SystemSettingsRepository,
          useValue: {
            findByKey: jest.fn(),
            upsert: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(SystemSettingsService);
    repo = module.get(SystemSettingsRepository);
  });

  describe('get()', () => {
    it('should fetch from repository on cache miss and return value', async () => {
      repo.findByKey.mockResolvedValue(makeSetting('admin@ged.local'));

      const result = await service.get(CHAVE);

      expect(result).toBe('admin@ged.local');
      expect(repo.findByKey).toHaveBeenCalledWith(CHAVE);
    });

    it('should return null when setting does not exist in DB', async () => {
      repo.findByKey.mockResolvedValue(null);

      const result = await service.get(CHAVE);

      expect(result).toBeNull();
    });

    it('should return cached value on subsequent calls without hitting DB again', async () => {
      repo.findByKey.mockResolvedValue(makeSetting('cached@ged.local'));

      await service.get(CHAVE);
      await service.get(CHAVE);

      expect(repo.findByKey).toHaveBeenCalledTimes(1);
    });

    it('should return null when setting has null value', async () => {
      repo.findByKey.mockResolvedValue(makeSetting(null));

      const result = await service.get(CHAVE);

      expect(result).toBeNull();
    });
  });

  describe('set()', () => {
    it('should persist value via repository', async () => {
      repo.upsert.mockResolvedValue(undefined);

      await service.set(CHAVE, 'new@ged.local');

      expect(repo.upsert).toHaveBeenCalledWith(CHAVE, 'new@ged.local');
    });

    it('should invalidate cache so next get() hits the DB', async () => {
      repo.findByKey
        .mockResolvedValueOnce(makeSetting('old@ged.local'))
        .mockResolvedValueOnce(makeSetting('new@ged.local'));
      repo.upsert.mockResolvedValue(undefined);

      await service.get(CHAVE); // populates cache
      await service.set(CHAVE, 'new@ged.local'); // invalidates
      const result = await service.get(CHAVE); // cache miss → DB

      expect(result).toBe('new@ged.local');
      expect(repo.findByKey).toHaveBeenCalledTimes(2);
    });

    it('should persist null value to clear the setting', async () => {
      repo.upsert.mockResolvedValue(undefined);

      await service.set(CHAVE, null);

      expect(repo.upsert).toHaveBeenCalledWith(CHAVE, null);
    });
  });
});
