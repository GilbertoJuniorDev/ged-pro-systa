import { Body, Controller, Get, Param, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Error as MongooseError } from 'mongoose';
import { QueryFailedError } from 'typeorm';
import * as request from 'supertest';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { UploadComLimite } from '@/common/upload/upload-com-limite';
import { configurarHttp } from '@/config/configurar-http';
import { ErrorLogsService } from '@/modules/error-logs/error-logs.service';

const ID = 'abcdefab-1111-4111-8111-abcdefabcdef';
const Arquivo = UploadComLimite({ campo: 'file', variavel: 'STORAGE_MAX_FILE_SIZE', oQue: 'O Conteúdo', multer: { defParamCharset: 'utf8' } });
let erroDoBanco: Error;
const recusar = (sql: string, code: string) => {
  erroDoBanco = new QueryFailedError(sql, [], Object.assign(new Error('detalhe do banco'), { code }));
};

@Controller('teste')
class TesteController {
  @Post()
  receber(@Body() corpo: unknown): unknown {
    return { corpo };
  }

  @Post('arquivo')
  @UseInterceptors(Arquivo)
  arquivo(@UploadedFile() file: { readonly originalname: string }): unknown {
    return { nome: file.originalname };
  }

  @Get('banco')
  banco(): never {
    throw erroDoBanco;
  }

  @Get('chave/:key')
  chave(@Param('key') key: string): unknown {
    return { key };
  }

  @Get(':id')
  um(@Param('id') id: string, @Query() query: unknown): unknown {
    return { id, query };
  }

  @Get(':id/partes/:parteId')
  parte(@Param('parteId') parteId: string): unknown {
    return { parteId };
  }
}

describe('Entrada malformada (integration)', () => {
  let app: NestExpressApplication;
  const errorLog = { log: jest.fn() };

  beforeAll(async () => {
    errorLog.log.mockResolvedValue(undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ TRUST_PROXY: 0 })] })],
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
  afterAll(() => app.close());

  const get = (caminho: string) => request(app.getHttpServer()).get(`/teste/${caminho}`);
  const post = (corpo: object) => request(app.getHttpServer()).post('/teste').send(corpo);

  it.each(['abc', 'null', `${ID}%00`, `${ID}0`, '1e30', '%25'])(
    'should answer 400 when the id in the path is %s',
    async (id) => {
      await get(id).expect(400);
      await get(`${ID}/partes/${id}`).expect(400);
    },
  );

  it('should take only ids as ids when another kind of name comes in the path', async () => {
    const { body } = await get('chave/portal.introText').expect(200);
    expect(body.data).toEqual({ key: 'portal.introText' });
  });

  it.each([
    ['a null character', '\0'],
    ['half of a character', '\ud800'],
  ])('should answer 400 when a text has %s, at any depth, and keep every other text', async (_caso, ruim) => {
    await post({ nome: `ab${ruim}cd` }).expect(400);
    await post({ itens: [{ nome: ruim }] }).expect(400);
    await post({ [`no${ruim}me`]: 'x' }).expect(400);

    const texto = 'ção 😀 \n\t';
    const { body } = await post({ nome: texto, vazio: null, numero: 1, sim: true }).expect(201);
    expect(body.data.corpo).toEqual({ nome: texto, vazio: null, numero: 1, sim: true });
  });

  it('should answer 400 when the body is a list, which no route takes', async () => {
    await post([]).expect(400);
    await post([{ nome: 'x' }]).expect(400);
  });

  it.each([
    ['lists', '[', ']'],
    ['objects', '{"a":', '}'],
  ])('should answer 400 when the body has %s inside one another without end', async (_caso, abre, fecha) => {
    const enviar = (niveis: number) =>
      request(app.getHttpServer())
        .post('/teste')
        .set('Content-Type', 'application/json')
        .send(`{"nome":${abre.repeat(niveis)}1${fecha.repeat(niveis)}}`);

    await enviar(15_000).expect(400);
    await enviar(10).expect(201);
  });

  it('should answer 400 when a filter or a file name has a null character', async () => {
    await get(`${ID}?search=a%00b`).expect(400);
    await get(`${ID}?lista=a&lista=%00`).expect(400);

    const enviar = (nome: string) => request(app.getHttpServer()).post('/teste/arquivo').attach('file', Buffer.from('x'), nome);
    const { body } = await enviar('ofício.pdf').expect(201);
    expect(body.data).toEqual({ nome: 'ofício.pdf' });
    await request(app.getHttpServer())
      .post('/teste/arquivo')
      .set('Content-Type', 'multipart/form-data; boundary=X')
      .send("--X\r\nContent-Disposition: form-data; name=\"file\"; filename*=UTF-8''a%00b.pdf\r\n\r\nx\r\n--X--\r\n")
      .expect(400);
  });

  it('should compare ids in lowercase, and leave the other texts as they came', async () => {
    const { body: lida } = await get(`${ID.toUpperCase()}?departamentoId=${ID.toUpperCase()}&search=${ID.toUpperCase()}`).expect(200);
    expect(lida.data).toEqual({ id: ID, query: { departamentoId: ID, search: ID.toUpperCase() } });

    const { body } = await post({
      classeId: ID.toUpperCase(),
      accessUserIds: [ID.toUpperCase()],
      departamentos: [{ departamentoId: ID.toUpperCase() }],
      nome: ID.toUpperCase(),
      externoId: 'ABC',
    }).expect(201);
    expect(body.data.corpo).toEqual({
      classeId: ID, accessUserIds: [ID], departamentos: [{ departamentoId: ID }], nome: ID.toUpperCase(), externoId: 'ABC',
    });
  });

  it.each([
    ['an id that is not one', 'SELECT', '22P02'],
    ['a number too big', 'SELECT', '22003'],
    ['a text too long', 'INSERT', '22001'],
    ['a date that does not exist', 'INSERT', '22008'],
    ['a null where it is not accepted', 'UPDATE', '23502'],
    ['an item that does not exist', 'INSERT', '23503'],
  ])('should answer 400 when the database refuses %s', async (_caso, sql, code) => {
    recusar(sql, code);
    errorLog.log.mockClear();

    const { body } = await get('banco').expect(400);

    expect(JSON.stringify(body)).not.toContain('detalhe do banco');
    expect(errorLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, stack: expect.stringContaining('detalhe do banco') }),
    );
  });

  it('should answer 400 when the error log database refuses a date', async () => {
    erroDoBanco = new MongooseError.CastError('date', 'Invalid Date', 'createdAt');
    const { body } = await get('banco').expect(400);
    expect(JSON.stringify(body)).not.toContain('createdAt');
  });

  it.each([
    ['the query is wrong', 'SELECT', '42601'],
    ['the item to remove is in use', 'DELETE', '23503'],
  ])('should keep answering 500 when %s', async (_caso, sql, code) => {
    recusar(sql, code);
    await get('banco').expect(500);
  });
});
