import { Body, Controller, Get, Logger, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { QueryFailedError } from 'typeorm';
import * as request from 'supertest';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { configurarHttp } from '@/config/configurar-http';
import { ErrorLogsService } from '@/modules/error-logs/error-logs.service';

const ERRO_DO_BANCO = 'invalid input syntax for type uuid: "abc"';

@Controller('teste')
class TesteController {
  @Post()
  receber(@Body() corpo: unknown): unknown {
    return corpo;
  }

  @Get('banco')
  consultar(): never {
    throw new QueryFailedError('SELECT * FROM documents WHERE id = $1', ['abc'], new Error(ERRO_DO_BANCO));
  }
}

describe('Respostas de erro (integration)', () => {
  let app: NestExpressApplication;
  let errorLog: { log: jest.Mock };

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    errorLog = { log: jest.fn().mockResolvedValue(undefined) };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ TRUST_PROXY: 0 })] }),
      ],
      controllers: [TesteController],
      providers: [
        { provide: ErrorLogsService, useValue: errorLog },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configurarHttp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  function enviar(corpo: string, tipo = 'application/json'): request.Test {
    return request(app.getHttpServer()).post('/teste').set('Content-Type', tipo).send(corpo);
  }

  function erroGenerico() {
    return {
      success: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Erro interno do servidor', statusCode: 500 },
      timestamp: expect.any(String),
    };
  }

  it('should answer a database error with the generic message and log the real one', async () => {
    const { body } = await request(app.getHttpServer()).get('/teste/banco').expect(500);

    expect(body).toEqual(erroGenerico());
    expect(errorLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'fatal', message: ERRO_DO_BANCO, stack: expect.any(String) }),
    );
  });

  it('should refuse another origin and log which one it was', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/teste/banco')
      .set('Origin', 'http://outra-origem.test')
      .expect(403);

    expect(body.error).toEqual({ code: 'FORBIDDEN', message: 'Origem não permitida', statusCode: 403 });
    expect(errorLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ stack: expect.stringContaining('http://outra-origem.test') }),
    );
  });

  // Quem errou foi o pedido: o status e a mensagem do Express dizem o que corrigir.
  it.each([
    ['malformed JSON', '{"a":', 'application/json', 400, /JSON/],
    ['a body above the limit', JSON.stringify({ a: 'x'.repeat(200_000) }), 'application/json', 413, /too large/],
    ['an unknown charset', '{}', 'application/json; charset=xyz', 415, /charset/],
  ])('should tell the client what is wrong with %s', async (_caso, corpo, tipo, status, mensagem) => {
    const { body } = await enviar(corpo, tipo).expect(status);

    expect(body.error).toMatchObject({ statusCode: status, message: expect.stringMatching(mensagem) });
    expect(errorLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'warn', statusCode: status }),
    );
  });
});
