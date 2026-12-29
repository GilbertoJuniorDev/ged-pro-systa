import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { DocumentAccessDepartment, DocumentAccessUser } from '@ged/database';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { PermissaoDaEmpresaGuard } from '@/modules/acesso/exige-permissao';
import { configurarHttp } from '@/config/configurar-http';
import { validate } from '@/config/env.validation';
import { AppearanceModule } from '@/modules/appearance/appearance.module';
import { PORTAL_APPEARANCE_REPOSITORY } from '@/modules/appearance/interfaces/portal-appearance-repository.interface';
import { SYSTEM_APPEARANCE_REPOSITORY } from '@/modules/appearance/interfaces/system-appearance-repository.interface';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DocumentsModule } from '@/modules/documents/documents.module';
import { HASH_CONTEUDO_REPOSITORY } from '@/modules/documents/protocolo/hash-conteudo-backfill.service';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { contaDoToken } from '../fakes/acesso.fakes';

const KB = 1024;
const MB = 1024 * KB;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

const ENV: Record<string, unknown> = {
  DATABASE_URL: 'postgresql://ged:ged@localhost:1/ged',
  JWT_SECRET: 'x'.repeat(32),
  JWT_REFRESH_SECRET: 'y'.repeat(32),
  MAIL_HOST: 'localhost',
  S3_BUCKET: 'ged-conteudos',
  S3_REGION: 'us-east-1',
};

// O que os módulos recebem do resto da aplicação. O DataSource nunca conecta.
@Global()
@Module({
  providers: [
    { provide: getDataSourceToken(), useValue: new DataSource({ type: 'postgres' }) },
    { provide: ModoUsoService, useValue: { permite: () => Promise.resolve(false) } },
  ],
  exports: [getDataSourceToken(), ModoUsoService],
})
class RestoDaAplicacaoModule {}

/** A linha única da Aparência, em memória. */
class AparenciaEmMemoria {
  private linha: Record<string, unknown> = {
    id: 'aparencia-1',
    logoPath: null,
    logoDarkPath: null,
    logoVersion: 0,
    updatedAt: new Date('2026-01-01'),
  };

  findSingleton = () => Promise.resolve({ ...this.linha });
  updateLogo = (dados: object) => {
    this.linha = { ...this.linha, ...dados };
    return this.findSingleton();
  };
}

// Sobe os módulos de verdade: são eles que ligam a configuração validada ao recebimento.
describe('Limites de tamanho (integration)', () => {
  let app: NestExpressApplication;
  let uploadsDir: string;
  let protocolados: { nome: string; tamanho: number }[];

  async function iniciar(env: Record<string, unknown> = {}): Promise<void> {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: () => validate({ ...ENV, UPLOADS_DIR: uploadsDir, ...env }),
        }),
        RestoDaAplicacaoModule,
        DocumentsModule,
        AppearanceModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (contexto: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) => {
          contexto.switchToHttp().getRequest().user = { sub: 'admin', email: 'a@ged.local', role: 'ADMIN' };
          return true;
        },
      })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissaoDaEmpresaGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(ContaAtualService)
      .useValue(contaDoToken.useValue)
      .overrideProvider(getRepositoryToken(DocumentAccessDepartment))
      .useValue({ find: () => Promise.resolve([]) })
      .overrideProvider(getRepositoryToken(DocumentAccessUser))
      .useValue({ find: () => Promise.resolve([]) })
      .overrideProvider(UploadDocumentUseCase)
      .useValue({
        execute: (_dados: unknown, { originalname, size }: Express.Multer.File) => {
          protocolados.push({ nome: originalname, tamanho: size });
          const document = {
            id: 'documento-1',
            temporalidadeId: null,
            dossieId: null,
            arquivoNome: originalname,
            arquivoTamanho: size,
          };
          return Promise.resolve({ document, jaRegistrado: false });
        },
      })
      .overrideProvider(HASH_CONTEUDO_REPOSITORY)
      .useValue({ listarSemHash: () => Promise.resolve([]) })
      .overrideProvider(SYSTEM_APPEARANCE_REPOSITORY)
      .useValue(new AparenciaEmMemoria())
      .overrideProvider(PORTAL_APPEARANCE_REPOSITORY)
      .useValue(new AparenciaEmMemoria())
      .overrideProvider(AuditLogsService)
      .useValue({ log: () => Promise.resolve() })
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configurarHttp(app);
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  }

  const protocolar = (tamanho: number, nome = 'contrato.pdf') =>
    request(app.getHttpServer())
      .post('/documents')
      .field('origem', 'NATO_DIGITAL')
      .field('tipoDocumentalId', '44444444-4444-4444-8444-444444444444')
      .attach('arquivo', Buffer.alloc(tamanho, 'a'), { filename: nome, contentType: 'application/pdf' });

  const enviarLogo = (scope: string, tamanho: number) =>
    request(app.getHttpServer())
      .post(`/admin/appearance/${scope}/logo`)
      .attach('logo', Buffer.concat([PNG, Buffer.alloc(tamanho - PNG.length)]), {
        filename: 'logo.png',
        contentType: 'image/png',
      });

  const logosGravados = (scope: string) =>
    fs.readdir(join(uploadsDir, 'branding', scope)).catch(() => []);

  beforeEach(async () => {
    protocolados = [];
    uploadsDir = await fs.mkdtemp(join(tmpdir(), 'ged-limites-'));
  });

  afterEach(async () => {
    await app.close();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  it('should apply the configured limit to the Conteúdo when it is lower than the default', async () => {
    await iniciar({ STORAGE_MAX_FILE_SIZE: String(1.5 * MB) });

    const recusado = await protocolar(1.5 * MB + 1).expect(413);
    expect(recusado.body.error.message).toBe('O Conteúdo passa do limite de 1,5 MB.');
    expect(protocolados).toEqual([]);

    await protocolar(1.5 * MB - 1, 'Relatório de Gestão.pdf').expect(201);
    expect(protocolados).toEqual([{ nome: 'Relatório de Gestão.pdf', tamanho: 1.5 * MB - 1 }]);
  });

  it('should apply the configured limit to the Conteúdo when it is higher than the default', async () => {
    await iniciar({ STORAGE_MAX_FILE_SIZE: String(26 * MB) });

    await protocolar(25 * MB + 1).expect(201);
    const recusado = await protocolar(26 * MB + 1).expect(413);
    expect(recusado.body.error.message).toBe('O Conteúdo passa do limite de 26 MB.');
  });

  it.each(['system', 'portal'])(
    'should apply the configured limit to the Logo of the %s Aparência, apart from the Conteúdo limit',
    async (scope) => {
      await iniciar({ BRANDING_LOGO_MAX_SIZE: String(3 * MB), STORAGE_MAX_FILE_SIZE: String(4 * MB) });

      const recusado = await enviarLogo(scope, 3 * MB + 1).expect(413);
      expect(recusado.body.error.message).toBe('O arquivo do Logo passa do limite de 3 MB.');
      expect(await logosGravados(scope)).toEqual([]);

      await enviarLogo(scope, 3 * MB - 1).expect(200);
      expect(await logosGravados(scope)).toHaveLength(1);
      await protocolar(3 * MB + 1).expect(201);
    },
  );

  it('should apply the default limits when the variables are absent', async () => {
    await iniciar();

    const conteudo = await protocolar(25 * MB + 1).expect(413);
    expect(conteudo.body.error.message).toBe('O Conteúdo passa do limite de 25 MB.');
    const logo = await enviarLogo('system', 2 * MB + 1).expect(413);
    expect(logo.body.error.message).toBe('O arquivo do Logo passa do limite de 2 MB.');
  });
});
