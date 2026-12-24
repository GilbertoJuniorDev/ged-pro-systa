import NextAuth, { type NextAuthConfig } from 'next-auth';
import type { CredentialsConfig } from 'next-auth/providers/credentials';
import { apiClient } from './api-client';
import './auth';

jest.mock('next-auth', () => ({ __esModule: true, default: jest.fn(() => ({})) }));
jest.mock('next-auth/providers/credentials', () => ({
  __esModule: true,
  default: (config: unknown) => config,
}));
jest.mock('./api-client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

const [{ providers }] = jest.mocked(NextAuth).mock.calls[0] as unknown as [NextAuthConfig];
const { authorize } = providers[0] as unknown as Pick<CredentialsConfig, 'authorize'>;

function entrar(cabecalhos: Record<string, string>) {
  const requisicao = { headers: new Headers(cabecalhos) } as Request;
  return authorize({ email: 'ana@ged.local', password: 'Senha@12345' }, requisicao);
}

beforeEach(() => {
  jest.mocked(apiClient.post).mockResolvedValue({ user: { id: 'u1' }, accessToken: 't' });
  jest.mocked(apiClient.get).mockResolvedValue({ departamentos: [] });
});

describe('login pelo servidor web', () => {
  it('should tell the API the visitor IP the proxy noted', async () => {
    await expect(entrar({ 'x-forwarded-for': '203.0.113.10' })).resolves.toMatchObject({ id: 'u1' });

    expect(apiClient.post).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({ email: 'ana@ged.local' }),
      { headers: { 'X-Forwarded-For': '203.0.113.10' } },
    );
  });

  it('should still log in when no proxy noted the IP', async () => {
    await expect(entrar({})).resolves.toMatchObject({ id: 'u1' });

    expect(apiClient.post).toHaveBeenLastCalledWith('/auth/login', expect.anything(), { headers: {} });
  });
});
