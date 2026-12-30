import { redirect } from 'next/navigation';
import { apiClient, ApiError } from './api-client';
import { perfilAoAbrir } from './perfil-ao-abrir';

jest.mock('next/navigation', () => ({
  redirect: jest.fn((rota: string) => {
    throw new Error(`redirect ${rota}`);
  }),
}));

const get = jest.spyOn(apiClient, 'get');

describe('perfilAoAbrir', () => {
  it('should read the perfil with the access of the session', async () => {
    get.mockResolvedValueOnce({ departamentos: [] });

    await expect(perfilAoAbrir('t')).resolves.toEqual({ departamentos: [] });
    expect(get).toHaveBeenCalledWith('/auth/me', { token: 't', signal: expect.any(AbortSignal) });
  });

  it.each([
    ['does not answer', new TypeError('fetch failed')],
    ['fails', new ApiError('Erro interno', 500, 'X')],
  ])('should let the page open without it when the API %s', async (_caso, erro) => {
    get.mockRejectedValueOnce(erro);

    await expect(perfilAoAbrir('t')).resolves.toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('should not open the page when the API says the session has ended', async () => {
    get.mockRejectedValueOnce(new ApiError('Sua sessão expirou.', 401, 'UNAUTHORIZED'));

    await expect(perfilAoAbrir('t')).rejects.toThrow('redirect /sessao-expirada');
  });
});
