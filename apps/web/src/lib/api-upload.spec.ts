import { waitFor } from '@testing-library/react';
import { apiClient, setUnauthorizedHandler } from './api-client';

/** O bastante do XMLHttpRequest para o envio: o teste faz o papel da rede. */
class FakeXhr {
  static last: FakeXhr;
  readonly upload = { onprogress: null as ((e: Partial<ProgressEvent>) => void) | null };
  readonly headers: Record<string, string> = {};
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  statusText = '';
  responseText = '';
  method = '';
  url = '';
  sent: unknown;

  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
  send(body: unknown): void {
    this.sent = body;
  }
  abort(): void {
    this.onabort?.();
  }
  respond(status: number, body: unknown): void {
    this.status = status;
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
    this.onload?.();
  }
}

const original = global.XMLHttpRequest;

describe('apiClient.upload', () => {
  beforeEach(() => {
    global.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  });

  afterEach(() => {
    global.XMLHttpRequest = original;
    setUnauthorizedHandler(null);
    jest.useRealTimers();
  });

  it('should post the form with the token, report the progress and unwrap the data', async () => {
    const form = new FormData();
    const onProgress = jest.fn();
    const resposta = apiClient.upload<{ id: string }>('/documents', form, { token: 't', onProgress });
    const xhr = FakeXhr.last;

    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    xhr.respond(201, { success: true, data: { id: 'doc-1' } });

    await expect(resposta).resolves.toEqual({ id: 'doc-1' });
    expect(xhr).toMatchObject({ method: 'POST', sent: form, headers: { Authorization: 'Bearer t' } });
    expect(xhr.url).toMatch(/\/documents$/);
    expect(onProgress.mock.calls).toEqual([[25], [100]]);
  });

  it('should throw the error the API answers', async () => {
    const resposta = apiClient.upload('/documents', new FormData());
    FakeXhr.last.respond(400, {
      success: false,
      error: { message: 'Tipo de arquivo não permitido', statusCode: 400, code: 'BADREQUEST' },
    });

    await expect(resposta).rejects.toMatchObject({
      message: 'Tipo de arquivo não permitido',
      statusCode: 400,
    });
  });

  it('should revalidate the session on a 401', async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    const resposta = apiClient.upload('/documents', new FormData());
    FakeXhr.last.respond(401, {});

    await expect(resposta).rejects.toMatchObject({ statusCode: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('should send the form again, once, when the token had expired', async () => {
    setUnauthorizedHandler(jest.fn().mockResolvedValue('novo'));
    const form = new FormData();
    const resposta = apiClient.upload('/documents', form, { token: 'velho' });
    const primeiro = FakeXhr.last;
    primeiro.respond(401, { error: { statusCode: 401, message: 'Sua sessão expirou.', details: { recusa: 'TOKEN_DE_ACESSO' } } });
    await waitFor(() => expect(FakeXhr.last).not.toBe(primeiro));
    FakeXhr.last.respond(201, { success: true, data: { id: 'doc-1' } });

    await expect(resposta).resolves.toEqual({ id: 'doc-1' });
    expect(FakeXhr.last).toMatchObject({ sent: form, headers: { Authorization: 'Bearer novo' } });
  });

  it.each([
    ['the connection drops', (xhr: FakeXhr) => xhr.onerror?.()],
    ['a success comes without the API body', (xhr: FakeXhr) => xhr.respond(200, '<html>')],
  ])('should throw a network error when %s', async (_caso, falhar) => {
    const resposta = apiClient.upload('/documents', new FormData());
    falhar(FakeXhr.last);

    await expect(resposta).rejects.toMatchObject({ statusCode: 0, code: 'NETWORK_ERROR' });
  });

  it('should give up when nothing moves for two minutes, and not while the upload advances', async () => {
    jest.useFakeTimers();
    const falha = jest.fn();
    const resposta = apiClient.upload('/documents', new FormData()).catch(falha);

    jest.advanceTimersByTime(110_000);
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
    jest.advanceTimersByTime(110_000);
    await Promise.resolve();
    expect(falha).not.toHaveBeenCalled();

    jest.advanceTimersByTime(10_000);
    await resposta;
    expect(falha).toHaveBeenCalledWith(expect.objectContaining({ code: 'NETWORK_ERROR' }));
  });
});
