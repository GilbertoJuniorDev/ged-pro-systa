import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { LogoStorageService } from './logo-storage.service';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);

function makeFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  return {
    fieldname: 'logo',
    originalname: 'logo.png',
    mimetype: 'image/png',
    buffer: PNG,
    size: PNG.length,
    ...overrides,
  } as unknown as Express.Multer.File;
}

describe('LogoStorageService', () => {
  let uploadsDir: string;
  let cwdSpy: jest.SpyInstance<string, []>;
  let service: LogoStorageService;

  beforeEach(async () => {
    uploadsDir = await fs.mkdtemp(join(tmpdir(), 'ged-branding-'));
    // process.cwd() é usado internamente para resolver UPLOADS_DIR — mockar aqui evita
    // depender do diretório real de execução do teste.
    cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(uploadsDir);
    const configService = { get: () => 'uploads' } as unknown as ConfigService;
    service = new LogoStorageService(configService);
  });

  afterEach(async () => {
    cwdSpy.mockRestore();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  it('saves a file under <baseDir>/branding/<scope>/ with a unique name', async () => {
    const saved = await service.save('system', makeFile());

    expect(saved.path).toMatch(/^system\/logo-[0-9a-f-]{36}\.png$/);
    expect(saved.mimeType).toBe('image/png');
    await expect(service.exists(saved.path)).resolves.toBe(true);

    const absolutePath = join(uploadsDir, 'uploads', 'branding', saved.path);
    const contents = await fs.readFile(absolutePath);
    expect(contents).toEqual(PNG);
  });

  it('uses distinct filenames for two uploads of the same scope', async () => {
    const first = await service.save('system', makeFile());
    const second = await service.save('system', makeFile());

    expect(first.path).not.toBe(second.path);
  });

  it('names and types the file by its content, whatever was declared', async () => {
    const saved = await service.save(
      'portal',
      makeFile({ mimetype: 'image/png', originalname: 'logo.exe', buffer: WEBP }),
    );

    expect(saved.path).toMatch(/\.webp$/);
    expect(saved.mimeType).toBe('image/webp');
  });

  it.each([
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['JPEG', Buffer.from('ffd8ffe000104a464946', 'hex')],
    ['a PNG signature and nothing else', PNG.subarray(0, 8)],
    ['another RIFF file', Buffer.from('RIFF\0\0\0\0WAVEfmt ')],
    ['empty', Buffer.alloc(0)],
  ])('refuses content that is not PNG or WebP: %s', async (_name, buffer) => {
    await expect(service.save('system', makeFile({ buffer }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(fs.readdir(join(uploadsDir, 'uploads'))).rejects.toThrow();
  });

  describe('exists', () => {
    it('returns false for a file that was never saved', async () => {
      await expect(service.exists('system/never-existed.png')).resolves.toBe(false);
    });
  });

  describe('delete', () => {
    it('removes a saved file', async () => {
      const saved = await service.save('system', makeFile());
      await service.delete(saved.path);
      await expect(service.exists(saved.path)).resolves.toBe(false);
    });

    it('is idempotent — deleting an already-removed file does not throw', async () => {
      await expect(service.delete('system/does-not-exist.png')).resolves.toBeUndefined();
    });
  });

  describe('getReadStream', () => {
    it('streams back the exact bytes that were saved', async () => {
      const saved = await service.save('system', makeFile());

      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        const stream = service.getReadStream(saved.path);
        stream.on('data', (chunk: string | Buffer) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        stream.on('end', resolve);
        stream.on('error', reject);
      });

      expect(Buffer.concat(chunks)).toEqual(PNG);
    });
  });
});
