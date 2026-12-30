import NextAuth, { type NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import type { CredentialsConfig } from 'next-auth/providers/credentials';
import { apiClient, ApiError } from './api-client';
import './auth';

jest.mock('next-auth', () => ({ __esModule: true, default: jest.fn(() => ({})), CredentialsSignin: class extends Error {} }));
jest.mock('next-auth/providers/credentials', () => ({
  __esModule: true,
  default: (config: unknown) => config,
}));
jest.mock('./api-client', () => ({
  ...jest.requireActual<object>('./api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

const [{ providers, callbacks }] = jest.mocked(NextAuth).mock.calls[0] as unknown as [NextAuthConfig];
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
      { headers: { 'X-Forwarded-For': '203.0.113.10' }, signal: expect.any(AbortSignal) },
    );
  });

  it('should still log in when no proxy noted the IP', async () => {
    await expect(entrar({})).resolves.toMatchObject({ id: 'u1' });

    expect(apiClient.post).toHaveBeenLastCalledWith('/auth/login', expect.anything(), { headers: {}, signal: expect.any(AbortSignal) });
  });

  it.each([[400], [401]])('should take a %i as wrong credentials', async (status) => {
    jest.mocked(apiClient.post).mockRejectedValueOnce(new ApiError('Credenciais inválidas', status, 'X'));

    await expect(entrar({})).resolves.toBeNull();
  });

  it.each([
    ['the API is down', new TypeError('fetch failed'), 'indisponivel'],
    ['the API fails', new ApiError('Erro interno', 500, 'X'), 'indisponivel'],
    ['there were too many attempts', new ApiError('Too Many Requests', 429, 'X'), 'tentativas'],
  ])('should tell the login screen when %s', async (_caso, erro, code) => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(apiClient.post).mockRejectedValueOnce(erro);

    await expect(entrar({})).rejects.toMatchObject({ code });
    log.mockRestore();
  });

  it('should tell the login screen when the login passes but the profile cannot be read', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(apiClient.get).mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(entrar({})).rejects.toMatchObject({ code: 'indisponivel' });
    log.mockRestore();
  });
});

describe('sessão com o acesso à API vencido', () => {
  const FIN = { id: 'dept-fin', nome: 'Financeiro' };
  const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
  const sessaoVencida = (): JWT => ({
    sub: 'u1', accessToken: 'vencido', refreshToken: 'r1', expiresAt: Date.now() - 1,
    departamentoAtivo: RH, temDepartamentos: true, profileCheckedAt: Date.now(),
  });
  const { jwt } = callbacks as { jwt: (pedido: unknown) => Promise<JWT> };
  const trocarPara = (token: JWT, selectedDepartmentId: string) =>
    jwt({ token, trigger: 'update', session: { selectedDepartmentId } });

  beforeEach(() => {
    jest.mocked(apiClient.post).mockReset().mockResolvedValue({ accessToken: 'novo', refreshToken: 'r2', expiresIn: 900 });
    // A API só diz o perfil a quem chega com o acesso em dia.
    jest.mocked(apiClient.get).mockImplementation((_rota, opcoes) =>
      opcoes?.token === 'novo'
        ? Promise.resolve({ permissoesDaEmpresa: [], modoUso: 'GED', departamentos: [FIN, RH] })
        : Promise.reject(new Error('401')),
    );
  });

  it('should renew it and still switch the departamento', async () => {
    await expect(trocarPara(sessaoVencida(), FIN.id)).resolves.toMatchObject({
      accessToken: 'novo', refreshToken: 'r2', departamentoAtivo: FIN,
    });
  });

  it('should end the session, without switching, when it can no longer be renewed', async () => {
    jest.mocked(apiClient.post).mockRejectedValue(new Error('401'));

    const encerrada = await trocarPara(sessaoVencida(), FIN.id);
    expect(encerrada).toMatchObject({ error: 'RefreshTokenError', departamentoAtivo: RH });

    await trocarPara(encerrada, FIN.id);
    expect(apiClient.post).toHaveBeenCalledTimes(1);
  });

  it.each(['VIEWER', 'SUPER_ADMIN'])('should end one from before the perfis (%s), without asking the API for anything', async (role) => {
    jest.mocked(apiClient.get).mockClear();
    const antiga = { ...sessaoVencida(), role, expiresAt: Date.now() + 60_000 };

    await expect(jwt({ token: antiga })).resolves.toMatchObject({ error: 'RefreshTokenError' });
    await expect(trocarPara(antiga, FIN.id)).resolves.toMatchObject({ error: 'RefreshTokenError' });
    expect(apiClient.post).not.toHaveBeenCalled();
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('should not renew one still valid', async () => {
    const valida = { ...sessaoVencida(), accessToken: 'novo', expiresAt: Date.now() + 60_000 };

    await expect(trocarPara(valida, FIN.id)).resolves.toMatchObject({ departamentoAtivo: FIN });
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  describe('token que a API recusou, ainda no prazo pelo relógio daqui', () => {
    const noPrazo = (): JWT => ({ ...sessaoVencida(), accessToken: 'recusado', expiresAt: Date.now() + 60_000 });
    const avisar = (token: JWT, tokenRecusado: string) => jwt({ token, trigger: 'update', session: { tokenRecusado } });

    it('should renew it, keeping the departamento', async () => {
      await expect(avisar(noPrazo(), 'recusado')).resolves.toMatchObject({
        accessToken: 'novo', refreshToken: 'r2', departamentoAtivo: RH,
      });
      expect(apiClient.post).toHaveBeenCalledWith('/auth/refresh', { refreshToken: 'r1' });
    });

    it('should not renew again when the session already has another token', async () => {
      const renovada = { ...noPrazo(), accessToken: 'novo' };

      await expect(avisar(renovada, 'recusado')).resolves.toMatchObject({ accessToken: 'novo', refreshToken: 'r1' });
      expect(apiClient.post).not.toHaveBeenCalled();
    });

    it('should end the session when it can no longer be renewed', async () => {
      jest.mocked(apiClient.post).mockRejectedValue(new Error('401'));

      await expect(avisar(noPrazo(), 'recusado')).resolves.toMatchObject({ error: 'RefreshTokenError' });
    });
  });
});
