import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { get, type IncomingMessage, type Server } from 'node:http';
import type { Socket } from 'node:net';
import { Readable } from 'node:stream';
import { setTimeout as esperar } from 'node:timers/promises';
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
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
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { ErrorLogsService } from '@/modules/error-logs/error-logs.service';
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
import { type StorageDeTeste, storageComServidor } from '../fakes/storage.fakes';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const PARTE = 64 * 1024;
const MB = 1024 * 1024;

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

// Conteúdo que não acaba sozinho: só fecha se alguém o fechar.
function streamSemFim(): Readable {
  return new Readable({
    read() {
      setImmediate(() => this.push(Buffer.alloc(PARTE)));
    },
  });
}

// Ouve só 'close': ouvir 'error' esconderia um erro que ninguém trata.
function fechou(stream: Readable): Promise<void> {
  return new Promise((resolve) => {
    if (stream.closed) resolve();
    else stream.once('close', () => resolve());
  });
}

describe('Download do Conteúdo (integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let tokenDeLogin: string;
  let documento: typeof documentoBase;
  let abrirStream: () => Readable | Promise<Readable>;
  let logDeErro: jest.SpyInstance;
  const errorLog = { log: jest.fn() };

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
        { provide: ErrorLogsService, useValue: errorLog },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        JwtStrategy,
        contaDoToken,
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
    errorLog.log.mockReset().mockResolvedValue(undefined);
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

    // O que o cliente recebe quando nenhum byte do Conteúdo chegou a sair.
    async function esperarErro(status: number, code: string, message: string): Promise<void> {
      const resposta = await baixar();
      const corpo: unknown = await resposta.json();

      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('content-type')).toContain('application/json');
      expect(resposta.headers.get('content-disposition')).toBeNull();
      expect(corpo).toEqual({
        success: false,
        error: { code, message, statusCode: status },
        timestamp: expect.any(String),
      });
    }

    const esperarStorageIndisponivel = () =>
      esperarErro(503, 'SERVICEUNAVAILABLE', 'Storage indisponível, tente novamente');

    function esperarNoErrorLog(statusCode: number, causa: string): void {
      expect(errorLog.log).toHaveBeenCalledTimes(1);
      expect(errorLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode,
          url: expect.stringContaining(DOC_ID),
          stack: expect.stringContaining(causa),
        }),
      );
    }

    it('should answer that the Storage is unavailable when it does not open the Conteúdo', async () => {
      guardar(randomBytes(10));
      abrirStream = () => Promise.reject(new Error('getaddrinfo ENOTFOUND storage.interno'));

      await esperarStorageIndisponivel();
      esperarNoErrorLog(503, 'getaddrinfo ENOTFOUND storage.interno');
    });

    it.each([
      ['before the first byte', 0],
      ['in the only part of the Conteúdo', 1],
    ])('should answer that the Storage is unavailable when it fails %s', async (_caso, partes) => {
      const conteudo = randomBytes(PARTE);
      guardar(conteudo);
      abrirStream = () => streamQueCai(emPartes(conteudo).slice(0, partes), new Error('conexão perdida'));

      await esperarStorageIndisponivel();
      esperarNoErrorLog(503, 'conexão perdida');
    });

    // Tentar de novo não resolve: o Conteúdo guardado não é o que o Documento registra.
    it.each([
      ['more than recorded', 3 * PARTE, PARTE],
      ['less than recorded', PARTE, 4 * PARTE],
      ['bytes for an empty Conteúdo', 10, 0],
    ])('should not ask to try again when the Storage has %s', async (_caso, guardado, registrado) => {
      guardar(randomBytes(guardado), { arquivoTamanho: registrado });

      await esperarErro(500, 'INTERNAL_SERVER_ERROR', 'Erro interno do servidor');
      esperarNoErrorLog(500, `bytes; o tamanho gravado é ${registrado}`);
    });

    // Cliente que pode desconectar quando quiser; `fetch` não garante quando fecha a conexão.
    function abrirDownload() {
      const requisicao = get(`${baseUrl}${rota}`, {
        agent: false,
        headers: { Authorization: `Bearer ${tokenDeLogin}` },
      });
      requisicao.on('error', () => undefined);
      return requisicao;
    }

    it('should close the Storage stream when the client disconnects midway', async () => {
      guardar(Buffer.alloc(0), { arquivoTamanho: 1024 * PARTE });
      const conteudo = streamSemFim();
      abrirStream = () => conteudo;

      const requisicao = abrirDownload();
      requisicao.on('response', (resposta) => {
        resposta.on('error', () => undefined);
        resposta.once('data', () => requisicao.destroy());
      });

      await fechou(conteudo);
      expect(conteudo.destroyed).toBe(true);
      expect(logDeErro).not.toHaveBeenCalled();
    });

    it('should close the Storage stream when the client disconnects before the Storage answers', async () => {
      guardar(Buffer.alloc(0), { arquivoTamanho: 1024 * PARTE });
      const conteudo = streamSemFim();
      const pedido = new Promise<() => void>((avisarPedido) => {
        abrirStream = () => new Promise((responder) => avisarPedido(() => responder(conteudo)));
      });
      const servidor: Server = app.getHttpServer();
      const conexaoAberta = once(servidor, 'connection');

      const requisicao = abrirDownload();
      const [conexao]: Socket[] = await conexaoAberta;
      const responder = await pedido;
      requisicao.destroy();
      await fechou(conexao);
      responder();

      await fechou(conteudo);
      expect(conteudo.destroyed).toBe(true);
      expect(logDeErro).not.toHaveBeenCalled();
    });

    describe('with the real Storage adapter', () => {
      let servidor: StorageDeTeste;

      async function guardarNoServidor(conteudo: Buffer): Promise<void> {
        guardar(conteudo);
        servidor = await storageComServidor(
          (_req, res) => {
            res.setHeader('content-length', conteudo.length);
            res.end(conteudo);
          },
          { conexaoMs: 1_000, semRespostaMs: 200, leitorParadoMs: 60_000 },
        );
        abrirStream = () => servidor.storage.getStream('chave') as Promise<Readable>;
      }

      afterEach(() => servidor.fechar());

      // Sem `ListBucket`, a AWS nega o acesso também quando a Chave não existe.
      it.each([
        ['a missing Chave', 404, 'NoSuchKey'],
        ['no access', 403, 'AccessDenied'],
      ])('should give the same answer for %s, and log the difference', async (_caso, status, codigo) => {
        guardar(randomBytes(10));
        servidor = await storageComServidor(
          (_req, res) => {
            res.writeHead(status, { 'content-type': 'application/xml' });
            res.end(`<Error><Code>${codigo}</Code><Message>negado</Message></Error>`);
          },
          { conexaoMs: 1_000, semRespostaMs: 2_000, leitorParadoMs: 60_000 },
        );
        abrirStream = () => servidor.storage.getStream('chave') as Promise<Readable>;

        await esperarStorageIndisponivel();
        esperarNoErrorLog(503, codigo);
        expect(JSON.stringify([errorLog.log.mock.calls, logDeErro.mock.calls])).not.toMatch(
          /segredo-de-teste|chave-de-teste|Signature/,
        );
      });

      it('should answer that the Storage is unavailable when it stops responding', async () => {
        guardar(randomBytes(10));
        servidor = await storageComServidor(() => undefined, {
          conexaoMs: 1_000,
          semRespostaMs: 200,
          leitorParadoMs: 60_000,
        });
        abrirStream = () => servidor.storage.getStream('chave') as Promise<Readable>;

        await esperarStorageIndisponivel();
        esperarNoErrorLog(503, 'TimeoutError');
      });

      it('should deliver the whole Conteúdo when the client is slow but keeps reading', async () => {
        const conteudo = randomBytes(12 * MB);
        await guardarNoServidor(conteudo);

        const [resposta]: IncomingMessage[] = await once(abrirDownload(), 'response');
        const recebido: Buffer[] = [];
        let desdeAPausa = 0;
        for await (const parte of resposta) {
          recebido.push(parte);
          desdeAPausa += parte.length;
          if (desdeAPausa < 2 * MB) continue;
          desdeAPausa = 0;
          // Mais que o limite de espera pelo Storage
          await esperar(500);
        }

        expect(Buffer.concat(recebido).equals(conteudo)).toBe(true);
      });

      it('should free the connection with the Storage when the client disconnects midway', async () => {
        await guardarNoServidor(Buffer.alloc(40 * MB));

        const requisicao = abrirDownload();
        const [resposta]: IncomingMessage[] = await once(requisicao, 'response');
        resposta.on('error', () => undefined);
        await once(resposta, 'readable');
        const [conexao] = servidor.conexoes;
        requisicao.destroy();

        await fechou(conexao);
        expect(servidor.conexoes.size).toBe(0);
      });
    });
  });
});
