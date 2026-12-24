import type { INestApplication } from '@nestjs/common';
import { Controller, Post, UseInterceptors } from '@nestjs/common';
import { MulterModule, type MulterModuleOptions } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { UploadComLimite } from './upload-com-limite';

const MB = 1024 * 1024;

@Controller('envios')
class EnviosController {
  @Post()
  @UseInterceptors(
    UploadComLimite({ campo: 'arquivo', variavel: 'BRANDING_LOGO_MAX_SIZE', oQue: 'O envio' }),
  )
  receber(): void {}
}

describe('UploadComLimite', () => {
  let app: INestApplication | undefined;

  async function iniciar(opcoes?: MulterModuleOptions): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: opcoes ? [MulterModule.register(opcoes)] : [],
      controllers: [EnviosController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    return app.init();
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('should keep the default limit of the variable when the module registers none', async () => {
    const server = (await iniciar()).getHttpServer();

    await request(server).post('/envios').attach('arquivo', Buffer.alloc(2 * MB - 1), 'a').expect(201);
    const { body } = await request(server)
      .post('/envios')
      .attach('arquivo', Buffer.alloc(2 * MB + 1), 'a')
      .expect(413);
    expect(body.message).toBe('O envio passa do limite de 2 MB.');
  });

  it.each([
    ['absent', {}],
    ['undefined', { limits: { fileSize: undefined } }],
    ['not a number', { limits: { fileSize: Number.NaN } }],
    ['infinite', { limits: { fileSize: Number.POSITIVE_INFINITY } }],
    ['zero', { limits: { fileSize: 0 } }],
  ])('should refuse to start when the registered limit is %s', async (_caso, opcoes) => {
    await expect(iniciar(opcoes)).rejects.toThrow(
      /Limite de tamanho inválido para BRANDING_LOGO_MAX_SIZE/,
    );
  });

  it('should keep the other errors as they are', async () => {
    const server = (await iniciar()).getHttpServer();

    await request(server).post('/envios').attach('outro', Buffer.from('a'), 'a').expect(400);
  });
});
