import {
  type ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { type ErrorLogsService } from '../../modules/error-logs/error-logs.service';
import {
  ERROR_LOG_LEVEL,
  ERROR_LOG_SOURCE,
} from '../../modules/error-logs/schemas/error-log.schema';

interface MockResponse {
  status: jest.Mock;
  json: jest.Mock;
}

function buildHost(
  request: Record<string, unknown>,
  response: MockResponse,
): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
      getNext: () => undefined,
    }),
  } as unknown as ArgumentsHost;
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let errorLogsService: jest.Mocked<Pick<ErrorLogsService, 'log'>>;
  let response: MockResponse;
  let request: Record<string, unknown>;

  beforeEach(() => {
    errorLogsService = { log: jest.fn().mockResolvedValue(undefined) };
    filter = new AllExceptionsFilter(
      errorLogsService as unknown as ErrorLogsService,
    );

    response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    request = {
      method: 'GET',
      url: '/test',
      originalUrl: '/test',
      headers: { 'user-agent': 'jest', 'x-request-id': 'req-1' },
      ip: '127.0.0.1',
      user: { sub: 'user-1', email: 'u@test.com' },
    };

    // Silence logger noise from filter internals
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should respond with standard error contract for HttpException', () => {
    const exc = new NotFoundException('Not found');

    filter.catch(exc, buildHost(request, response));

    expect(response.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    const payload = response.json.mock.calls[0]?.[0] as {
      success: boolean;
      error: { code: string; message: string; statusCode: number };
      timestamp: string;
    };
    expect(payload.success).toBe(false);
    expect(payload.error.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(payload.error.code).toBe('NOTFOUND');
    expect(payload.error.message).toBe('Not found');
    expect(typeof payload.timestamp).toBe('string');
  });

  it('should pass on the details an HttpException carries, and nothing when it has none', () => {
    const itens = [{ id: 'a', motivo: 'x' }];
    filter.catch(new NotFoundException({ message: 'm', details: { itens } }), buildHost(request, response));
    filter.catch(new NotFoundException('m'), buildHost(request, response));

    const [comDetalhes, sem] = response.json.mock.calls.map(([corpo]) => corpo.error);
    expect(comDetalhes).toEqual({ code: 'NOTFOUND', message: 'm', statusCode: 404, details: { itens } });
    expect(sem).not.toHaveProperty('details');
  });

  it('should classify HttpException < 500 as warn level', () => {
    filter.catch(new NotFoundException('x'), buildHost(request, response));

    expect(errorLogsService.log).toHaveBeenCalledTimes(1);
    const arg = errorLogsService.log.mock.calls[0]?.[0];
    expect(arg?.level).toBe(ERROR_LOG_LEVEL.WARN);
    expect(arg?.source).toBe(ERROR_LOG_SOURCE.API);
    expect(arg?.statusCode).toBe(HttpStatus.NOT_FOUND);
  });

  it('should classify HttpException >= 500 as error level', () => {
    const exc = new HttpException(
      'boom',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );

    filter.catch(exc, buildHost(request, response));

    const arg = errorLogsService.log.mock.calls[0]?.[0];
    expect(arg?.level).toBe(ERROR_LOG_LEVEL.ERROR);
    expect(arg?.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  });

  it('should classify non-HTTP exceptions as fatal with statusCode 500', () => {
    const err = new Error('crash');

    filter.catch(err, buildHost(request, response));

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    const arg = errorLogsService.log.mock.calls[0]?.[0];
    expect(arg?.level).toBe(ERROR_LOG_LEVEL.FATAL);
    expect(arg?.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(arg?.code).toBe('INTERNAL_SERVER_ERROR');
    expect(arg?.stack).toBe(err.stack);
  });

  it('should answer a non-HTTP exception with a generic message and keep the real one in the log', () => {
    const err = new Error('connect ECONNREFUSED 10.0.0.5:5432');

    filter.catch(err, buildHost(request, response));

    expect(response.status).toHaveBeenCalledWith(500);
    const [corpo] = response.json.mock.calls[0] ?? [];
    expect(corpo.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Erro interno do servidor',
      statusCode: 500,
    });
    const [log] = errorLogsService.log.mock.calls[0] ?? [];
    expect(log?.message).toBe('connect ECONNREFUSED 10.0.0.5:5432');
    expect(log?.stack).toBe(err.stack);
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('connect ECONNREFUSED 10.0.0.5:5432'),
      err.stack,
    );
  });

  // O error log exige uma mensagem: sem ela o registro se perderia.
  it.each([
    ['an Error without a message', Object.assign(new Error(), { name: 'AggregateError' }), 'AggregateError'],
    ['a thrown value that is not an Error', 'falhou', 'falhou'],
  ])('should log something readable for %s', (_caso, lancado, mensagem) => {
    filter.catch(lancado, buildHost(request, response));

    expect(response.json.mock.calls[0]?.[0].error.message).toBe('Erro interno do servidor');
    expect(errorLogsService.log.mock.calls[0]?.[0].message).toBe(mensagem);
  });

  it('should keep the message of an HttpException and log its whole chain of causes', () => {
    const origem = new Error('getaddrinfo ENOTFOUND storage.interno');
    // Como nos erros do SDK: o nome vem depois da criação, e há dados que não podem ir ao log.
    const causa = Object.assign(new Error('Access Denied', { cause: origem }), {
      name: 'AccessDenied',
      $response: { headers: { authorization: 'credencial-secreta' } },
    });
    const exc = new ServiceUnavailableException('Storage indisponível, tente novamente', { cause: causa });

    filter.catch(exc, buildHost(request, response));

    const [corpo] = response.json.mock.calls[0] ?? [];
    expect(corpo.error).toEqual({
      code: 'SERVICEUNAVAILABLE',
      message: 'Storage indisponível, tente novamente',
      statusCode: 503,
    });
    const [log] = errorLogsService.log.mock.calls[0] ?? [];
    expect(log?.message).toBe('Storage indisponível, tente novamente');
    expect(log?.stack).toContain(exc.stack);
    expect(log?.stack).toContain('Causa: AccessDenied: Access Denied');
    expect(log?.stack).toContain('Causa: Error: getaddrinfo ENOTFOUND storage.interno');
    expect(JSON.stringify(log)).not.toContain('credencial-secreta');
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('503'),
      expect.stringContaining('Causa: AccessDenied: Access Denied'),
    );
  });

  it('should stop at a cause that repeats', () => {
    const err = new Error('a');
    err.cause = new Error('b', { cause: err });

    filter.catch(err, buildHost(request, response));

    const [log] = errorLogsService.log.mock.calls[0] ?? [];
    expect(log?.stack?.match(/Causa: /g)).toHaveLength(1);
  });

  it('should include request metadata (method, url, ip, userAgent, requestId, userId, userEmail)', () => {
    filter.catch(new NotFoundException('x'), buildHost(request, response));

    const arg = errorLogsService.log.mock.calls[0]?.[0];
    expect(arg?.method).toBe('GET');
    expect(arg?.url).toBe('/test');
    expect(arg?.ip).toBe('127.0.0.1');
    expect(arg?.userAgent).toBe('jest');
    expect(arg?.requestId).toBe('req-1');
    expect(arg?.userId).toBe('user-1');
    expect(arg?.userEmail).toBe('u@test.com');
  });

  it('should keep the token of a link out of the log', () => {
    request['url'] = request['originalUrl'] = '/public/documents/1/download?token=abc.def&x=1';

    filter.catch(new Error('falhou'), buildHost(request, response));

    expect(errorLogsService.log.mock.calls[0]?.[0].url).toBe(
      '/public/documents/1/download?token=[REDACTED]&x=1',
    );
    expect(JSON.stringify(jest.mocked(Logger.prototype.error).mock.calls)).not.toContain('abc.def');
  });

  it('should not throw when errorLogsService.log rejects (fail-safe)', () => {
    errorLogsService.log.mockRejectedValueOnce(new Error('mongo down'));

    expect(() =>
      filter.catch(new NotFoundException('x'), buildHost(request, response)),
    ).not.toThrow();
  });
});
