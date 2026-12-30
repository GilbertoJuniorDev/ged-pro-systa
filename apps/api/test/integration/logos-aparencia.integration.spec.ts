import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as request from 'supertest';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { PermissaoDaEmpresaGuard } from '@/modules/acesso/exige-permissao';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { LogoStorageService } from '@/modules/appearance/logo-storage.service';
import { PortalAppearanceController } from '@/modules/appearance/portal-appearance.controller';
import { PortalAppearanceService } from '@/modules/appearance/portal-appearance.service';
import { SystemAppearanceController } from '@/modules/appearance/system-appearance.controller';
import { SystemAppearanceService } from '@/modules/appearance/system-appearance.service';
import { PORTAL_APPEARANCE_REPOSITORY } from '@/modules/appearance/interfaces/portal-appearance-repository.interface';
import { SYSTEM_APPEARANCE_REPOSITORY } from '@/modules/appearance/interfaces/system-appearance-repository.interface';
import { PublicAppearanceController } from '@/modules/public/public-appearance.controller';
import { bancoComPermissoes } from '../fakes/acesso.fakes';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8L')]);
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

/** A linha única da tabela, em memória. */
class InMemoryAppearance {
  private row: Record<string, unknown> = {
    id: 'aparencia-1',
    primaryColor: '#16a34a', secondaryColor: '#facc15', backgroundColor: '#14532d', useDefaultTheme: false,
    logoPath: null, logoMimeType: null, logoDarkPath: null, logoDarkMimeType: null, logoVersion: 0,
    heroTitle: 'Título', heroSubtitle: 'Subtítulo', footerMessage: 'Mensagem',
    updatedAt: new Date('2026-01-01'),
  };

  findSingleton = () => Promise.resolve({ ...this.row });
  update = (data: object) => {
    this.row = { ...this.row, ...data };
    return this.findSingleton();
  };
  updateColors = this.update;
  updateLogo = this.update;
}

describe.each(['system', 'portal'] as const)('Logos da Aparência: %s (integration)', (scope) => {
  let app: INestApplication;
  let uploadsDir: string;
  let repo: InMemoryAppearance;
  const auditoria = { log: jest.fn().mockResolvedValue(undefined) };

  const http = () => request(app.getHttpServer());
  const enviar = (arquivo: Buffer, query = '', declarado = { filename: 'logo.png', contentType: 'image/png' }) =>
    http().post(`/admin/appearance/${scope}/logo${query}`).attach('logo', arquivo, declarado);
  const publico = async (background?: string) => {
    const res = await http()
      .get(`/public/appearance/${scope}/logo${background ? `?background=${background}` : ''}`)
      .buffer(true)
      .parse((r, done) => {
        const partes: Buffer[] = [];
        r.on('data', (parte: Buffer) => partes.push(parte));
        r.on('end', () => done(null, Buffer.concat(partes)));
      });
    return res.status === 200 ? [res.headers['content-type'], (res.body as Buffer).toString('hex')] : res.status;
  };
  const gravados = () => fs.readdir(join(uploadsDir, 'branding', scope)).catch(() => []);

  const png = ['image/png', PNG.toString('hex')];
  const webp = ['image/webp', WEBP.toString('hex')];

  beforeEach(async () => {
    auditoria.log.mockClear();
    uploadsDir = await fs.mkdtemp(join(tmpdir(), 'ged-logos-'));
    repo = new InMemoryAppearance();
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [SystemAppearanceController, PortalAppearanceController, PublicAppearanceController],
      providers: [
        SystemAppearanceService,
        PortalAppearanceService,
        LogoStorageService,
        { provide: SYSTEM_APPEARANCE_REPOSITORY, useValue: repo },
        { provide: PORTAL_APPEARANCE_REPOSITORY, useValue: repo },
        { provide: ConfigService, useValue: { get: () => uploadsDir } },
        { provide: AuditLogsService, useValue: auditoria },
        bancoComPermissoes({}),
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (contexto: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) => {
          contexto.switchToHttp().getRequest().user = { sub: 'admin', email: 'a@ged.local', superAdmin: false };
          return true;
        },
      })
      .overrideGuard(PermissaoDaEmpresaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });
  afterEach(async () => {
    await app.close();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  it('should serve the only Logo sent on both backgrounds', async () => {
    const res = await enviar(PNG, '?background=dark').expect(200);

    expect(res.body.data).toMatchObject({ hasLogo: true, hasLightLogo: false, hasDarkLogo: true, logoVersion: 1 });
    expect(await publico('light')).toEqual(png);
    expect(await publico('dark')).toEqual(png);
    expect(await publico()).toEqual(png);
  });

  it('should serve each Logo on its own background, and tell the public endpoint both exist', async () => {
    await enviar(PNG, '?background=light').expect(200);
    await enviar(WEBP, '?background=dark').expect(200);

    expect(await publico('light')).toEqual(png);
    expect(await publico('dark')).toEqual(webp);
    const { body } = await http().get(`/public/appearance/${scope}`).expect(200);
    expect(body.data).toMatchObject({ hasLogo: true, hasLightLogo: true, hasDarkLogo: true, logoVersion: 2 });
    expect(body.data).not.toHaveProperty('logoPath');
    expect(body.data).not.toHaveProperty('logoDarkPath');
  });

  it('should take the upload without a background as the light one, as before', async () => {
    const res = await enviar(PNG).expect(200);

    expect(res.body.data).toMatchObject({ hasLightLogo: true, hasDarkLogo: false });
  });

  it('should remove one Logo, leaving the other on both backgrounds, or both at once', async () => {
    await enviar(PNG, '?background=light').expect(200);
    await enviar(WEBP, '?background=dark').expect(200);

    await http().delete(`/admin/appearance/${scope}/logo?background=light`).expect(200);
    expect(await publico('light')).toEqual(webp);

    await enviar(PNG, '?background=light').expect(200);
    const res = await http().delete(`/admin/appearance/${scope}/logo`).expect(200);
    expect(res.body.data).toMatchObject({ hasLogo: false, hasLightLogo: false, hasDarkLogo: false });
    expect(await publico('dark')).toBe(404);
  });

  it.each([
    ['SVG', SVG, { filename: 'logo.svg', contentType: 'image/svg+xml' }],
    ['SVG declared as PNG', SVG, { filename: 'logo.png', contentType: 'image/png' }],
    ['JPEG', JPEG, { filename: 'logo.jpg', contentType: 'image/jpeg' }],
    ['JPEG declared as WebP', JPEG, { filename: 'logo.webp', contentType: 'image/webp' }],
    ['empty file', Buffer.alloc(0), { filename: 'logo.png', contentType: 'image/png' }],
  ])('should refuse a %s with a clear message, keeping the current Logo', async (_nome, arquivo, declarado) => {
    await enviar(PNG).expect(200);

    const res = await enviar(arquivo, '?background=light', declarado).expect(400);

    expect(res.body.error.message).toBe(
      'Formato não aceito: envie o Logo em PNG ou WebP. SVG e JPEG não são aceitos.',
    );
    expect(await publico('light')).toEqual(png);
    expect(await gravados()).toHaveLength(1);
  });

  it('should accept a real PNG or WebP whatever name and type were declared', async () => {
    await enviar(WEBP, '?background=light', { filename: 'logo.jpg', contentType: 'image/jpeg' }).expect(200);

    expect(await publico('light')).toEqual(webp);
    expect(await gravados()).toEqual([expect.stringMatching(/\.webp$/)]);
  });

  it('should refuse a file above 2 MB, in Portuguese', async () => {
    const res = await enviar(Buffer.concat([PNG, Buffer.alloc(2_097_152)])).expect(413);

    expect(res.body.error.message).toBe('O arquivo do Logo passa do limite de 2 MB.');
    expect(await gravados()).toEqual([]);
  });

  it('should refuse an unknown background and a request without a file', async () => {
    const res = await enviar(PNG, '?background=roxo').expect(400);
    expect(res.body.error.message).toMatch(/fundo do logo inválido/i);
    await http().post(`/admin/appearance/${scope}/logo`).expect(400);
    expect(await gravados()).toEqual([]);
  });

  it('should record which Logo changed in the Auditoria', async () => {
    await enviar(PNG, '?background=dark').expect(200);

    expect(auditoria.log).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: `${scope}_appearance.logo_updated`,
        dadosAnteriores: { logoDarkPath: null },
        dadosNovos: { logoDarkPath: expect.stringMatching(new RegExp(`^${scope}/`)) },
      }),
    );
  });
});
