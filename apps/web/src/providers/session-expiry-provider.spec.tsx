import { act, render, waitFor } from '@testing-library/react';
import type { Session } from 'next-auth';
import type { SessionContextValue } from 'next-auth/react';
import { getCsrfToken, getSession, useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { setUnauthorizedHandler } from '@/lib/api-client';
import { SESSION_ERROR, SESSION_EXPIRED_ROUTE } from '@/lib/session-expiry';
import { recarregarEm } from '@/lib/recarregar';
import { SessionExpiryProvider } from './session-expiry-provider';

jest.mock('next-auth/react', () => ({ useSession: jest.fn(), getSession: jest.fn(), getCsrfToken: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(), usePathname: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ setUnauthorizedHandler: jest.fn() }));
jest.mock('@/lib/recarregar', () => ({ recarregarEm: jest.fn() }));

const mockUseSession = jest.mocked(useSession);
const mockGetSession = jest.mocked(getSession);
const mockUseRouter = jest.mocked(useRouter);
const mockUsePathname = jest.mocked(usePathname);
const mockSetUnauthorizedHandler = jest.mocked(setUnauthorizedHandler);

/** Rota protegida qualquer — fora de toda a lista de EXEMPT_PREFIXES do provider. */
const PROTECTED_ROUTE = '/documentos';

const routerMock = {
  back: jest.fn(),
  forward: jest.fn(),
  refresh: jest.fn(),
  push: jest.fn(),
  replace: jest.fn(),
  prefetch: jest.fn(),
} satisfies ReturnType<typeof useRouter>;

/** O aviso ao servidor da web, com o token recusado. */
const pedir = jest.fn();

const updateSession: SessionContextValue['update'] = async () => null;

const VALID_SESSION: Session = {
  expires: '2099-01-01T00:00:00.000Z',
  user: { id: 'user-1', name: 'Usuário', email: 'user@test.com' },
};

const EXPIRED_SESSION: Session = { ...VALID_SESSION, error: SESSION_ERROR.REFRESH_TOKEN };

function sessionContext(session: Session | null): SessionContextValue {
  return session === null
    ? { data: null, status: 'unauthenticated', update: updateSession }
    : { data: session, status: 'authenticated', update: updateSession };
}

function renderProvider(pathname: string, session: Session | null) {
  mockUsePathname.mockReturnValue(pathname);
  mockUseSession.mockReturnValue(sessionContext(session));

  return render(<SessionExpiryProvider />);
}

/** Primeiro argumento não-nulo registrado em `setUnauthorizedHandler` — o handler de 401. */
function registeredHandler(): NonNullable<Parameters<typeof setUnauthorizedHandler>[0]> {
  for (const [handler] of mockSetUnauthorizedHandler.mock.calls) {
    if (handler !== null) return handler;
  }

  throw new Error('SessionExpiryProvider did not register an unauthorized handler');
}

describe('SessionExpiryProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseRouter.mockReturnValue(routerMock);
    mockGetSession.mockResolvedValue(null);
    jest.mocked(getCsrfToken).mockResolvedValue('csrf');
    global.fetch = pedir;
    pedir.mockResolvedValue({ ok: true });
  });

  it('should redirect to the session-expired route when the session carries a RefreshTokenError', () => {
    renderProvider(PROTECTED_ROUTE, EXPIRED_SESSION);

    expect(routerMock.replace).toHaveBeenCalledWith(SESSION_EXPIRED_ROUTE);
    expect(routerMock.replace).toHaveBeenCalledWith('/sessao-expirada');
  });

  it('should not redirect when the session has no error', () => {
    renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it('should not redirect when the session is null', () => {
    renderProvider(PROTECTED_ROUTE, null);

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it('should not redirect when the pathname is inside the public portal', () => {
    renderProvider('/portal/algum-doc', EXPIRED_SESSION);

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it('should not redirect when it is already on the session-expired route', () => {
    renderProvider(SESSION_EXPIRED_ROUTE, EXPIRED_SESSION);

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it('should register an unauthorized handler when it mounts on a protected route', () => {
    renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    expect(mockSetUnauthorizedHandler).toHaveBeenCalledWith(expect.any(Function));
  });

  it('should not register an unauthorized handler when the route is exempt', () => {
    renderProvider('/login', VALID_SESSION);
    renderProvider('/convite', VALID_SESSION);

    expect(mockSetUnauthorizedHandler).not.toHaveBeenCalled();
  });

  describe('token renovado', () => {
    /** Um token como o da API, com o corpo em base64url. */
    const tokenDe = (sub: string, exp: number) =>
      `h.${Buffer.from(JSON.stringify({ sub, exp, nome: 'João ÿ' })).toString('base64url')}.s`;
    const VENCIDO = tokenDe('user-1', 1);
    const sessaoCom = (accessToken: string, extra: Partial<Session> = {}): Session => ({
      ...VALID_SESSION, user: { ...VALID_SESSION.user, accessToken }, ...extra,
    });

    it('should give the new token of the same person', async () => {
      const novo = tokenDe('user-1', 2);
      mockGetSession.mockResolvedValue(sessaoCom(novo));
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);

      await expect(registeredHandler()(VENCIDO)).resolves.toBe(novo);
    });

    it('should first tell the web server which token was refused, whatever its clock says', async () => {
      const ordem: string[] = [];
      pedir.mockImplementation(async () => ordem.push('aviso'));
      mockGetSession.mockImplementation(async () => {
        ordem.push('sessão');
        return sessaoCom(tokenDe('user-1', 2));
      });
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);

      await registeredHandler()(VENCIDO);

      expect(ordem).toEqual(['aviso', 'sessão']);
      const [url, { method, body }] = pedir.mock.calls[0];
      expect([url, method]).toEqual(['/api/auth/session', 'POST']);
      expect(JSON.parse(body)).toEqual({ csrfToken: 'csrf', data: { tokenRecusado: VENCIDO } });
    });

    it('should only read the session again when it was not the token', async () => {
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);

      await expect(registeredHandler()(undefined)).resolves.toBeUndefined();
      expect(mockGetSession).toHaveBeenCalledTimes(1);
      expect(pedir).not.toHaveBeenCalled();
    });

    it('should still renew for a refused token that arrives while the session is only being read', async () => {
      const novo = tokenDe('user-1', 2);
      mockGetSession.mockResolvedValueOnce(sessaoCom(VENCIDO)).mockResolvedValue(sessaoCom(novo));
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);
      const handleUnauthorized = registeredHandler();

      const lendo = handleUnauthorized(undefined);
      await expect(handleUnauthorized(VENCIDO)).resolves.toBe(novo);
      await lendo;
      expect(pedir).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['the session kept the same token', () => Promise.resolve(sessaoCom(VENCIDO))],
      ['someone else is signed in now', () => Promise.resolve(sessaoCom(tokenDe('user-2', 2)))],
      ['the session ended', () => Promise.resolve(sessaoCom(tokenDe('user-1', 2), { error: SESSION_ERROR.REFRESH_TOKEN }))],
      ['nobody is signed in', () => Promise.resolve(null)],
      ['the web server does not answer', () => Promise.reject(new Error('fora'))],
    ])('should give none when %s', async (_caso, sessao) => {
      mockGetSession.mockImplementation(sessao);
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);

      await expect(registeredHandler()(VENCIDO)).resolves.toBeUndefined();
    });

    it('should renew the session once for every request refused together, and again later', async () => {
      const novo = tokenDe('user-1', 2);
      mockGetSession.mockResolvedValue(sessaoCom(novo));
      renderProvider(PROTECTED_ROUTE, VALID_SESSION);
      const handleUnauthorized = registeredHandler();

      await expect(Promise.all([handleUnauthorized(VENCIDO), handleUnauthorized(VENCIDO)])).resolves.toEqual([novo, novo]);
      expect(mockGetSession).toHaveBeenCalledTimes(1);

      await handleUnauthorized(novo);
      expect(mockGetSession).toHaveBeenCalledTimes(2);
    });
  });

  it('should unregister the unauthorized handler when it unmounts', () => {
    const { unmount } = renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    unmount();

    expect(mockSetUnauthorizedHandler).toHaveBeenLastCalledWith(null);
  });
});

// Outra aba saiu, ou entrou com outra conta: esta não pode seguir mostrando o que era da pessoa.
describe('SessionExpiryProvider, com a sessão mudada em outra aba', () => {
  const resposta = (corpo: unknown) => ({ ok: true, json: () => Promise.resolve(corpo) });

  function mudarPara(tela: ReturnType<typeof renderProvider>, session: Session | null): void {
    mockUseSession.mockReturnValue(sessionContext(session));
    tela.rerender(<SessionExpiryProvider />);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseRouter.mockReturnValue(routerMock);
    global.fetch = pedir;
  });

  it('should load the login page when the session is gone', async () => {
    pedir.mockResolvedValue(resposta(null));
    const tela = renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    mudarPara(tela, null);

    await waitFor(() => expect(recarregarEm).toHaveBeenCalledWith('/login'));
  });

  it.each([
    ['the server cannot be reached', () => Promise.reject(new Error('rede'))],
    ['the session is still there', () => Promise.resolve(resposta(VALID_SESSION))],
  ])('should stay when %s', async (_caso, responder) => {
    pedir.mockImplementation(responder);
    const tela = renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    mudarPara(tela, null);
    await act(() => new Promise((segue) => setTimeout(segue, 0)));

    expect(pedir).toHaveBeenCalledWith('/api/auth/session', { cache: 'no-store' });
    expect(recarregarEm).not.toHaveBeenCalled();
  });

  it('should start over when another person signed in', () => {
    const tela = renderProvider(PROTECTED_ROUTE, VALID_SESSION);

    mudarPara(tela, { ...VALID_SESSION, user: { ...VALID_SESSION.user, id: 'user-2' } });

    expect(recarregarEm).toHaveBeenCalledWith('/');
  });

  it('should leave the public pages alone', async () => {
    pedir.mockResolvedValue(resposta(null));
    const tela = renderProvider('/portal', VALID_SESSION);

    mudarPara(tela, null);
    await act(() => new Promise((segue) => setTimeout(segue, 0)));

    expect(recarregarEm).not.toHaveBeenCalled();
  });
});
