import NextAuth, { type NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import type { CredentialsConfig } from 'next-auth/providers/credentials';
import { apiClient } from './api-client';
import './auth';

jest.mock('next-auth', () => ({ __esModule: true, default: jest.fn(() => ({})) }));
jest.mock('next-auth/providers/credentials', () => ({
  __esModule: true,
  default: (config: unknown) => config,
}));
jest.mock('./api-client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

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
      { headers: { 'X-Forwarded-For': '203.0.113.10' } },
    );
  });

  it('should still log in when no proxy noted the IP', async () => {
    await expect(entrar({})).resolves.toMatchObject({ id: 'u1' });

    expect(apiClient.post).toHaveBeenLastCalledWith('/auth/login', expect.anything(), { headers: {} });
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
        ? Promise.resolve({ role: 'VIEWER', permissoesDaEmpresa: [], modoUso: 'GED', departamentos: [FIN, RH] })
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

  it('should not renew one still valid', async () => {
    const valida = { ...sessaoVencida(), accessToken: 'novo', expiresAt: Date.now() + 60_000 };

    await expect(trocarPara(valida, FIN.id)).resolves.toMatchObject({ departamentoAtivo: FIN });
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});
