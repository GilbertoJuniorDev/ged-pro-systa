import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { Readable } from 'node:stream';
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  DOCUMENT_FASE,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DocumentLead,
  Dossie,
  NIVEL_ACESSO,
} from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { PublicDocumentsController } from '@/modules/public/public-documents.controller';
import { PublicDocumentsRepository } from '@/modules/public/public-documents.repository';
import { PublicDocumentsService } from '@/modules/public/public-documents.service';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const PARTE = 64 * 1024;

const documentoBase = {
  id: DOC_ID,
  nome: 'Relatório',
  descricao: null,
  validade: null,
  nivelAcesso: NIVEL_ACESSO.PUBLICO,
  departamentoId: null,
  classeId: null,
  classe: null,
  temporalidadeId: null,
  temporalidade: null,
  dossieId: null,
  fase: DOCUMENT_FASE.CORRENTE,
  faseDesde: '2020-01-01',
  dataDocumento: '2020-01-01',
  arquivoNome: 'relatorio.pdf',
  arquivoChave: 'chave',
  arquivoMimeType: 'application/pdf',
  arquivoTamanho: 0,
  isActive: true,
  exigeCadastro: false,
  excluidoEm: null,
};

function emPartes(conteudo: Buffer): Buffer[] {
  const partes: Buffer[] = [];
  for (let i = 0; i < conteudo.length; i += PARTE) partes.push(conteudo.subarray(i, i + PARTE));
  return partes;
}

// Entrega as partes uma a uma e então falha, como uma conexão com o Storage que cai.
function streamQueCai(partes: Buffer[], erro?: Error): Readable {
  const restantes = [...partes];
  return new Readable({
    read() {
      const parte = restantes.shift();
      if (parte) this.push(parte);
      else setTimeout(() => this.destroy(erro), 20);
    },
  });
}

describe('Download do Conteúdo (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let tokenDeLogin: string;
  let documento: typeof documentoBase;
  let abrirStream: () => Readable;
  let logDeErro: jest.SpyInstance;

  beforeAll(async () => {
    const findById = (id: string) => Promise.resolve(id === DOC_ID ? documento : null);
    const semLinhas = { find: jest.fn().mockResolvedValue([]) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [DocumentsController, PublicDocumentsController],
      providers: [
        DocumentsService,
        PublicDocumentsService,
        { provide: PublicDocumentsRepository, useValue: { findById } },
        { provide: DOCUMENT_REPOSITORY, useValue: { findById } },
        { provide: STORAGE_SERVICE, useValue: { getStream: () => Promise.resolve(abrirStream()) } },
        { provide: getRepositoryToken(DocumentLead), useValue: {} },
        { provide: getRepositoryToken(Dossie), useValue: {} },
        { provide: getRepositoryToken(DocumentAccessDepartment), useValue: semLinhas },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: semLinhas },
        { provide: getDataSourceToken(), useValue: {} },
        { provide: ClassesService, useValue: {} },
        { provide: UploadDocumentUseCase, useValue: {} },
        { provide: ApplyDocumentConfidentialityUseCase, useValue: {} },
        { provide: AuditLogsService, useValue: {} },
        { provide: USER_PERMISSIONS_SERVICE, useValue: {} },
        { provide: UserDepartmentsService, useValue: { findByUserId: () => Promise.resolve([]) } },
        { provide: ModoUsoService, useValue: { permite: () => Promise.resolve(true) } },
        JwtStrategy,
        Reflector,
        RolesGuard,
        PermissionsGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    // Servidor e cliente HTTP de verdade: só assim se vê o que chega quando a conexão cai.
    const server: Server = await app.listen(0, '127.0.0.1');
    const endereco = server.address();
    if (endereco === null || typeof endereco === 'string') throw new Error('servidor sem porta');
    baseUrl = `http://127.0.0.1:${endereco.port}`;
    tokenDeLogin = moduleRef
      .get(JwtService)
      .sign({ sub: 'user-uuid-1', email: 'u@ged.local', role: 'ADMIN' });
  });

  beforeEach(() => {
    logDeErro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function guardar(conteudo: Buffer, overrides: Partial<typeof documentoBase> = {}): void {
    documento = { ...documentoBase, arquivoTamanho: conteudo.length, ...overrides };
    abrirStream = () => Readable.from(emPartes(conteudo));
  }

  describe.each([
    ['interno', `/documents/${DOC_ID}/download`],
    ['do portal', `/public/documents/${DOC_ID}/download`],
  ])('download %s', (_caminho, rota) => {
    function baixar(): Promise<Response> {
      return fetch(`${baseUrl}${rota}`, { headers: { Authorization: `Bearer ${tokenDeLogin}` } });
    }

    async function baixarTudo(): Promise<Buffer> {
      return Buffer.from(await (await baixar()).arrayBuffer());
    }

    it.each([
      ['has several parts', 5 * PARTE + 123],
      ['fits in one part', 10],
      ['is empty', 0],
    ])('should deliver the same bytes when the Conteúdo %s', async (_caso, tamanho) => {
      const conteudo = randomBytes(tamanho);
      guardar(conteudo);

      const resposta = await baixar();
      const recebido = Buffer.from(await resposta.arrayBuffer());

      expect(resposta.status).toBe(200);
      expect(resposta.headers.get('content-type')).toBe('application/pdf');
      expect(resposta.headers.get('content-length')).toBe(String(tamanho));
      expect(recebido.equals(conteudo)).toBe(true);
    });

    it('should send the name with accents and an ASCII alternative', async () => {
      guardar(Buffer.from('x'), { arquivoNome: 'Relatório de Gestão.pdf' });

      const resposta = await baixar();
      await resposta.arrayBuffer();

      expect(resposta.headers.get('content-disposition')).toBe(
        `attachment; filename="Relat_rio de Gest_o.pdf"; filename*=UTF-8''Relat%C3%B3rio%20de%20Gest%C3%A3o.pdf`,
      );
    });

    it.each([
      ['fails', new Error('conexão perdida')],
      ['closes without an error', undefined],
    ])('should make the client fail when the Storage %s midway', async (_caso, erro) => {
      const conteudo = randomBytes(5 * PARTE);
      guardar(conteudo);
      abrirStream = () => streamQueCai(emPartes(conteudo).slice(0, 3), erro);

      await expect(baixarTudo()).rejects.toThrow();
      expect(logDeErro).toHaveBeenCalledWith(expect.stringContaining(DOC_ID), expect.anything());
    });

    it.each([
      ['is larger than', 3 * PARTE - 1],
      ['is much larger than', PARTE],
      ['is smaller than', 3 * PARTE + 1],
    ])(
      'should make the client fail when the Conteúdo %s the size recorded in the Documento',
      async (_caso, arquivoTamanho) => {
        guardar(randomBytes(3 * PARTE), { arquivoTamanho });

        await expect(baixarTudo()).rejects.toThrow();
        expect(logDeErro).toHaveBeenCalledWith(expect.stringContaining(DOC_ID), expect.anything());
      },
    );

    it('should make the client fail when the Storage rejects the Conteúdo after its last byte', async () => {
      const conteudo = randomBytes(3 * PARTE);
      guardar(conteudo);
      abrirStream = () => streamQueCai(emPartes(conteudo), new Error('checksum diferente'));

      await expect(baixarTudo()).rejects.toThrow();
    });
  });
});
