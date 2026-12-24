import { Readable } from 'node:stream';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DocumentLead } from '@ged/database';
import { configurarHttp } from '@/config/configurar-http';
import { validate } from '@/config/env.validation';
import { PublicDocumentsController } from '@/modules/public/public-documents.controller';
import { PublicDocumentsRepository } from '@/modules/public/public-documents.repository';
import { PublicDocumentsService } from '@/modules/public/public-documents.service';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';

const DOC_ID = '33333333-3333-4333-8333-333333333333';
const CONTEUDO = 'conteudo';
const VISITANTE_A = '203.0.113.10';
const VISITANTE_B = '198.51.100.20';
// O supertest conecta pela interface local: é o endereço de quem fala direto com a API
const CONEXAO_DIRETA = /^(::ffff:)?127\.0\.0\.1$/;

const ENV: Record<string, unknown> = {
  DATABASE_URL: 'postgresql://ged:ged@localhost:1/ged',
  JWT_SECRET: 'x'.repeat(32),
  JWT_REFRESH_SECRET: 'y'.repeat(32),
  MAIL_HOST: 'localhost',
  S3_BUCKET: 'ged-conteudos',
  S3_REGION: 'us-east-1',
};

const CADASTRO = {
  email: 'visitante@example.com',
  nome: 'Fulano de Tal',
  documento: '111.444.777-35',
  tipoDocumento: 'CPF',
};

describe('Configuração HTTP (integration)', () => {
  let app: NestExpressApplication;
  let cadastros: { ipCliente: string | null }[];

  async function iniciar(env: Record<string, unknown> = {}): Promise<void> {
    cadastros = [];
    const documento = {
      id: DOC_ID,
      exigeCadastro: false,
      arquivoNome: 'edital.txt',
      arquivoChave: 'chave',
      arquivoMimeType: 'text/plain',
      arquivoTamanho: CONTEUDO.length,
    };
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: () => validate({ ...ENV, ...env }),
        }),
        JwtModule.register({ secret: 'x'.repeat(32) }),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
      ],
      controllers: [PublicDocumentsController],
      providers: [
        PublicDocumentsService,
        {
          provide: PublicDocumentsRepository,
          useValue: { findById: () => Promise.resolve(documento) },
        },
        {
          provide: getRepositoryToken(DocumentLead),
          useValue: {
            create: (dados: unknown) => dados,
            save: (dados: { ipCliente: string | null }) => {
              cadastros.push(dados);
              return Promise.resolve(dados);
            },
          },
        },
        {
          provide: STORAGE_SERVICE,
          useValue: { getStream: () => Promise.resolve(Readable.from([Buffer.from(CONTEUDO)])) },
        },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configurarHttp(app);
    await app.init();
  }

  function comIp(req: request.Test, cabecalho?: string): request.Test {
    return cabecalho === undefined ? req : req.set('X-Forwarded-For', cabecalho);
  }

  function cadastrar(cabecalho?: string): request.Test {
    const req = request(app.getHttpServer()).post(`/public/documents/${DOC_ID}/acesso`);
    return comIp(req, cabecalho).send(CADASTRO);
  }

  function baixar(cabecalho?: string): request.Test {
    const req = request(app.getHttpServer()).get(`/public/documents/${DOC_ID}/download`);
    return comIp(req, cabecalho);
  }

  afterEach(async () => {
    await app.close();
  });

  const LIMITES = [
    ['cadastros', 5, cadastrar],
    ['downloads', 10, baixar],
  ] as const;

  describe('IP do visitante com 1 proxy confiável', () => {
    beforeEach(() => iniciar({ TRUST_PROXY: '1' }));

    it.each(LIMITES)(
      'should keep a separate limit of %s for each visitor',
      async (_nome, limite, chamar) => {
        for (let i = 0; i < limite; i++) await chamar(VISITANTE_A).expect(200);

        await chamar(VISITANTE_A).expect(429);
        await chamar(VISITANTE_B).expect(200);
      },
    );

    it('should record the visitor IP in the registration', async () => {
      await cadastrar(VISITANTE_A).expect(200);

      expect(cadastros).toEqual([expect.objectContaining({ ipCliente: VISITANTE_A })]);
    });

    it('should use only the IP added by the proxy when the client sent its own header', async () => {
      for (let i = 1; i <= 5; i++) await cadastrar(`192.0.2.${i}, ${VISITANTE_A}`).expect(200);

      await cadastrar(`192.0.2.6, ${VISITANTE_A}`).expect(429);
      expect(cadastros.map((c) => c.ipCliente)).toEqual(Array(5).fill(VISITANTE_A));
    });

    it('should use the connection address when the request did not come through the proxy', async () => {
      await cadastrar().expect(200);

      expect(cadastros[0]?.ipCliente).toMatch(CONEXAO_DIRETA);
    });
  });

  describe.each([
    ['is 0', { TRUST_PROXY: '0' }],
    ['is absent', {}],
  ])('IP do visitante when TRUST_PROXY %s', (_caso, env) => {
    beforeEach(() => iniciar(env));

    it('should ignore the IP header sent by the client', async () => {
      for (let i = 1; i <= 5; i++) await cadastrar(`192.0.2.${i}`).expect(200);

      await cadastrar('192.0.2.6').expect(429);
      expect(cadastros).toHaveLength(5);
      for (const { ipCliente } of cadastros) expect(ipCliente).toMatch(CONEXAO_DIRETA);
    });
  });

  describe('demais regras', () => {
    beforeEach(() => iniciar());

    it('should send the security headers and keep the request ID', async () => {
      const { headers } = await baixar().set('X-Request-Id', 'req-1').expect(200);

      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['strict-transport-security']).toBeDefined();
      expect(headers['x-request-id']).toBe('req-1');
    });

    it('should create a request ID when the client sends none', async () => {
      const { headers } = await baixar().expect(200);

      expect(headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('should allow only the origin of the frontend', async () => {
      const permitida = await baixar().set('Origin', 'http://localhost:3000').expect(200);
      expect(permitida.headers['access-control-allow-origin']).toBe('http://localhost:3000');
      expect(permitida.headers['access-control-allow-credentials']).toBe('true');

      const outra = await baixar().set('Origin', 'http://outra-origem.test');
      expect(outra.status).toBe(500);
      expect(outra.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('should reject unknown fields and wrap the successful response', async () => {
      await cadastrar().send({ ...CADASTRO, desconhecido: 1 }).expect(400);

      const { body } = await cadastrar().expect(200);
      expect(body).toEqual({
        success: true,
        data: { downloadToken: expect.any(String) },
        message: expect.any(String),
        timestamp: expect.any(String),
      });
    });
  });
});
