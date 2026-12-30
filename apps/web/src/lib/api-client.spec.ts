import { RECUSA_DO_TOKEN } from '@ged/types';
import { setActiveDepartmentId } from './active-department-header';
import { RECUSA_DE_DEPARTAMENTO } from '@ged/types';
import { apiClient, ApiError, setDepartmentRefusedHandler, setUnauthorizedHandler } from './api-client';
import { downloadFile } from './download';

const mockFetch = jest.fn();

/** Resposta bem-sucedida, envelopada como o backend real responde: { success, data, message, timestamp }. */
function okResponse<T>(data: T) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({ success: true, data, message: '', timestamp: new Date().toISOString() }),
  } as unknown as Response;
}

/** Resposta de erro, envelopada como o AllExceptionsFilter real responde: { success: false, error }. */
function errorResponse(statusCode: number, statusText: string, error: Record<string, unknown>) {
  return {
    ok: false,
    status: statusCode,
    statusText,
    headers: { get: () => null },
    json: async () => ({ success: false, error, timestamp: new Date().toISOString() }),
  } as unknown as Response;
}

describe('apiClient', () => {
  beforeEach(() => {
    global.fetch = mockFetch;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should resolve with data on successful GET request', async () => {
    const mockData = { id: '1', name: 'Doc' };
    mockFetch.mockResolvedValue(okResponse(mockData));

    const result = await apiClient.get<typeof mockData>('/documents/1');

    expect(result).toEqual(mockData);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/documents/1'),
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('should tell the API the active departamento, only while there is one', async () => {
    mockFetch.mockResolvedValue(okResponse({}));
    const enviado = () => mockFetch.mock.lastCall[1].headers['X-Departamento-Ativo'];

    setActiveDepartmentId('dept-1');
    await apiClient.get('/documents/1');
    expect(enviado()).toBe('dept-1');
    await downloadFile('/documents/1/download', 't', 'a.pdf').catch(() => undefined);
    expect(enviado()).toBe('dept-1');

    setActiveDepartmentId(undefined);
    await apiClient.get('/documents/1');
    expect(enviado()).toBeUndefined();
  });

  it('should throw ApiError with statusCode and message on non-ok response', async () => {
    mockFetch.mockResolvedValue(
      errorResponse(401, 'Unauthorized', { message: 'Unauthorized', statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    await expect(apiClient.get('/protected')).rejects.toThrow(ApiError);
    await expect(apiClient.get('/protected')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Unauthorized',
      code: 'UNAUTHORIZED',
    });
  });

  it('should carry the details the API sends with an error', async () => {
    const details = { itensNaoClassificados: [{ tipo: 'dossie', id: 'd1', motivo: 'Encerrado' }] };
    mockFetch.mockResolvedValue(
      errorResponse(409, 'Conflict', { message: 'Encerrado', statusCode: 409, code: 'CONFLICT', details }),
    );

    await expect(apiClient.post('/lote', {})).rejects.toMatchObject({ statusCode: 409, details });
  });

  it('should send JSON body on POST request', async () => {
    const payload = { email: 'user@test.com', password: 'password123' };
    mockFetch.mockResolvedValue(okResponse({ accessToken: 'tok' }));

    await apiClient.post('/auth/login', payload);

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    );
  });

  it('should include Authorization header when token is provided', async () => {
    mockFetch.mockResolvedValue(okResponse({}));

    await apiClient.get('/me', { token: 'my-secret-token' });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer my-secret-token',
        }),
      }),
    );
  });

  // --- o departamento pedido (setDepartmentRefusedHandler) ---

  describe('quando a API recusa o departamento pedido', () => {
    const recusar = (details: unknown, statusCode = 403) =>
      (global.fetch as jest.Mock).mockResolvedValue(
        errorResponse(statusCode, 'Forbidden', { message: 'Não', statusCode, code: 'FORBIDDEN', details }),
      );
    const handler = jest.fn();

    beforeEach(() => {
      handler.mockClear();
      setDepartmentRefusedHandler(handler);
    });
    afterEach(() => setDepartmentRefusedHandler(null));

    it('should say so to who keeps the perfil, and still throw', async () => {
      recusar({ recusa: RECUSA_DE_DEPARTAMENTO });
      await expect(apiClient.get('/documents?departamentoId=d1')).rejects.toMatchObject({ statusCode: 403 });
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it.each([[undefined], [null], [{ recusa: 'OUTRA' }], ['texto']])('should not take another 403 for it: %j', async (details) => {
      recusar(details);
      await expect(apiClient.get('/documents/1')).rejects.toBeInstanceOf(ApiError);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  // --- guard de sessão expirada (setUnauthorizedHandler) ---

  /** O handler é estado de módulo — precisa ser desregistrado para os testes ficarem isolados. */
  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it('should invoke the unauthorized handler when the API responds 401', async () => {
    const handleUnauthorized = jest.fn();
    setUnauthorizedHandler(handleUnauthorized);
    mockFetch.mockResolvedValue(
      errorResponse(401, 'Unauthorized', { message: 'Unauthorized', statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    await expect(apiClient.get('/documents')).rejects.toThrow(ApiError);

    expect(handleUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('should not invoke the unauthorized handler when the API responds 403', async () => {
    const handleUnauthorized = jest.fn();
    setUnauthorizedHandler(handleUnauthorized);
    mockFetch.mockResolvedValue(
      errorResponse(403, 'Forbidden', { message: 'Forbidden', statusCode: 403, code: 'FORBIDDEN' }),
    );

    await expect(apiClient.get('/documents')).rejects.toThrow(ApiError);

    expect(handleUnauthorized).not.toHaveBeenCalled();
  });

  it('should not invoke the unauthorized handler when the 401 comes from an /auth/ endpoint', async () => {
    const handleUnauthorized = jest.fn();
    setUnauthorizedHandler(handleUnauthorized);
    mockFetch.mockResolvedValue(
      errorResponse(401, 'Unauthorized', { message: 'Unauthorized', statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    await expect(apiClient.post('/auth/refresh', {})).rejects.toThrow(ApiError);

    expect(handleUnauthorized).not.toHaveBeenCalled();
  });

  it('should still throw ApiError when the unauthorized handler runs', async () => {
    const handleUnauthorized = jest.fn();
    setUnauthorizedHandler(handleUnauthorized);
    mockFetch.mockResolvedValue(
      errorResponse(401, 'Unauthorized', { message: 'Token expirado', statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    await expect(apiClient.get('/documents')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Token expirado',
      code: 'UNAUTHORIZED',
    });
    expect(handleUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('should not throw when a 401 arrives and no handler is registered', async () => {
    mockFetch.mockResolvedValue(
      errorResponse(401, 'Unauthorized', { message: 'Unauthorized', statusCode: 401, code: 'UNAUTHORIZED' }),
    );

    await expect(apiClient.get('/documents')).rejects.toBeInstanceOf(ApiError);
  });

  describe('pedido recusado porque o token venceu', () => {
    const VENCEU = 'Sua sessão expirou. Entre novamente para continuar.';
    const recusa = () =>
      errorResponse(401, 'Unauthorized', {
        message: VENCEU, statusCode: 401, code: 'UNAUTHORIZED', details: { recusa: RECUSA_DO_TOKEN },
      });
    const tokens = () => mockFetch.mock.calls.map(([, { headers }]) => headers.Authorization);

    it('should renew the session and send the same request again, with the new token', async () => {
      setUnauthorizedHandler(jest.fn().mockResolvedValue('novo'));
      setActiveDepartmentId('dept-1');
      mockFetch.mockImplementationOnce(async () => {
        setActiveDepartmentId('dept-2'); // a pessoa trocou de departamento enquanto isso
        return recusa();
      });
      mockFetch.mockResolvedValueOnce(okResponse({ id: 'd1' }));

      await expect(apiClient.patch('/documents/d1', { nome: 'Novo' }, { token: 'velho' })).resolves.toEqual({ id: 'd1' });
      setActiveDepartmentId(undefined);

      const [[url, primeiro], [outraUrl, segundo]] = mockFetch.mock.calls;
      expect(tokens()).toEqual(['Bearer velho', 'Bearer novo']);
      expect([outraUrl, segundo.method, segundo.body]).toEqual([url, 'PATCH', primeiro.body]);
      expect(segundo.headers['X-Departamento-Ativo']).toBe('dept-1');
    });

    it('should say that the session ended when the second one is refused too, without a third', async () => {
      setUnauthorizedHandler(jest.fn().mockResolvedValue('novo'));
      mockFetch.mockImplementation(async () => recusa());

      await expect(apiClient.post('/documents', {}, { token: 'velho' })).rejects.toMatchObject({ statusCode: 401, message: VENCEU });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should not send again when there is no new token', async () => {
      setUnauthorizedHandler(jest.fn().mockResolvedValue(undefined));
      mockFetch.mockImplementation(async () => recusa());

      await expect(apiClient.post('/documents', {}, { token: 'velho' })).rejects.toMatchObject({ message: VENCEU });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a 401 given by the route', async () => errorResponse(401, 'Unauthorized', { message: 'Senha errada', statusCode: 401 })],
      ['a 500', async () => errorResponse(500, 'Error', { message: 'Erro', statusCode: 500, details: { recusa: RECUSA_DO_TOKEN } })],
      ['a dropped connection', async () => Promise.reject(new TypeError('Failed to fetch'))],
    ])('should never repeat after %s: the request may have been done', async (_caso, resposta) => {
      setUnauthorizedHandler(jest.fn().mockResolvedValue('novo'));
      mockFetch.mockImplementation(resposta);

      await expect(apiClient.post('/documents', {}, { token: 'velho' })).rejects.toThrow();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should tell which token was refused, and none when it was not the token', async () => {
      const handleUnauthorized = jest.fn().mockResolvedValue(undefined);
      setUnauthorizedHandler(handleUnauthorized);
      mockFetch.mockImplementationOnce(async () => recusa());
      mockFetch.mockImplementationOnce(async () => errorResponse(401, 'Unauthorized', { message: 'Senha errada', statusCode: 401 }));

      await expect(apiClient.get('/documents', { token: 'velho' })).rejects.toThrow();
      await expect(apiClient.get('/documents', { token: 'velho' })).rejects.toThrow();
      expect(handleUnauthorized.mock.calls).toEqual([['velho'], [undefined]]);
    });

    it('should do the same for a download, and say why when it cannot', async () => {
      setUnauthorizedHandler(jest.fn().mockResolvedValue('novo'));
      mockFetch.mockImplementation(async () => recusa());

      await expect(downloadFile('/documents/1/download', 'velho', 'a.pdf')).rejects.toThrow(VENCEU);
      expect(tokens()).toEqual(['Bearer velho', 'Bearer novo']);
    });
  });
});
