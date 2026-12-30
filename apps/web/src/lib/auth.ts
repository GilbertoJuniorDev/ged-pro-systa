import { headers } from 'next/headers';
import NextAuth, { CredentialsSignin } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { NextAuthConfig } from 'next-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { FALHA_NO_LOGIN, type FalhaNoLogin } from '@/lib/falha-no-login';
import { rememberedDepartmentOf } from '@/lib/last-department';
import { fetchPerfil } from '@/lib/perfil';
import { anotarEncerrada, foiEncerrada } from '@/lib/sessao-encerrada';
import { SESSION_ERROR } from '@/lib/session-expiry';
import { applyProfile, isProfileStale, refreshProfile, sessionUserOf, updateSession } from '@/lib/session-profile';
import type { AuthUser } from '@/types';
import type { AuthTokensResponse } from '@ged/types';

/**
 * O IP que o proxy anotou, repassado à API: sem isso, todo login sai com o endereço deste servidor.
 * Quanto do cabeçalho vale, a API decide (`TRUST_PROXY`).
 */
function visitorIp(cabecalhos: Pick<Headers, 'get'>): Record<string, string> {
  const forwardedFor = cabecalhos.get('x-forwarded-for');
  return forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {};
}

/** Quanto se espera pela API antes de dizer à pessoa que ela não respondeu. */
const LOGIN_TIMEOUT_MS = 15_000;
/** Quanto o "Sair" espera pela API. Neste navegador, a sessão termina com ou sem ela. */
const LOGOUT_TIMEOUT_MS = 5_000;

/** Leva à tela de login o motivo, em `code`. */
class LoginIndisponivel extends CredentialsSignin {
  constructor(readonly code: FalhaNoLogin) {
    super();
  }
}

/** Credencial recusada é `null`; o resto não diz nada sobre a credencial, e a tela mostra outra coisa. */
function recusaDoLogin(error: unknown): null {
  const status = error instanceof ApiError ? error.statusCode : undefined;
  if (status === 400 || status === 401) return null;
  console.error('[Auth] o login não chegou ao fim:', error instanceof Error ? error.message : String(error));
  throw new LoginIndisponivel(status === 429 ? FALHA_NO_LOGIN.TENTATIVAS : FALHA_NO_LOGIN.INDISPONIVEL);
}

/** Renova um pouco antes de vencer: a API conta o prazo desde antes de a resposta chegar aqui. */
const venceEm = (expiresIn: number): number => Date.now() + expiresIn * 900;

/** O token que o navegador diz ter sido recusado pela API (`SessionExpiryProvider`). */
const tokenRecusadoEm = (pedido: unknown): unknown =>
  (pedido as { readonly tokenRecusado?: unknown } | null | undefined)?.tokenRecusado;

const config: NextAuthConfig = {
  trustHost: true,
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'E-mail', type: 'email' },
        password: { label: 'Senha', type: 'password' },
        rememberMe: { label: 'Lembrar de mim', type: 'checkbox' },
        lastDepartments: { type: 'hidden' },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials?.password) return null;

        try {
          const response = await apiClient.post<AuthTokensResponse>(
            '/auth/login',
            {
              email: credentials.email,
              password: credentials.password,
              rememberMe: credentials.rememberMe === 'true',
            },
            { headers: visitorIp(request.headers), signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS) },
          );

          return {
            id: response.user.id,
            email: response.user.email,
            name: response.user.name,
            accessToken: response.accessToken,
            refreshToken: response.refreshToken,
            expiresIn: response.expiresIn,
            perfil: await fetchPerfil(response.accessToken),
            lastDepartmentId: rememberedDepartmentOf(credentials.lastDepartments, response.user.id),
          } satisfies AuthUser;
        } catch (error: unknown) {
          return recusaDoLogin(error);
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (trigger === 'signIn' && user) {
        const authUser = user as AuthUser;
        token.sessaoId = crypto.randomUUID();
        token.accessToken = authUser.accessToken;
        token.refreshToken = authUser.refreshToken;
        token.expiresAt = venceEm(authUser.expiresIn);
        return applyProfile(token, authUser.perfil, authUser.lastDepartmentId);
      }

      // Sessão de antes dos perfis: a API não aceita mais o token dela. A pessoa entra de novo.
      if ('role' in token) return { ...token, error: SESSION_ERROR.REFRESH_TOKEN };
      if (await foiEncerrada(token)) return null;

      // Vale também para a tela que pede uma mudança: com o acesso vencido, a API não a confirmaria.
      const reread = () => (trigger === 'update' ? updateSession(token, session) : refreshProfile(token));

      const expiresAt = token.expiresAt as number | undefined;
      // Quem sabe se o token vale é a API: se ela o recusou, renova, diga o que disser o relógio daqui.
      const recusado = trigger === 'update' && tokenRecusadoEm(session) === token.accessToken;
      if (!recusado && expiresAt && Date.now() < expiresAt) {
        return trigger === 'update' || isProfileStale(token) ? reread() : token;
      }

      // O refresh já falhou antes: não adianta martelar a API a cada request.
      // Middleware, cada render RSC e cada refetch de sessão passam por aqui.
      if (token.error === SESSION_ERROR.REFRESH_TOKEN) {
        return token;
      }

      try {
        const refreshed = await apiClient.post<AuthTokensResponse>(
          '/auth/refresh',
          { refreshToken: token.refreshToken as string },
        );
        token.accessToken = refreshed.accessToken;
        token.refreshToken = refreshed.refreshToken;
        token.expiresAt = venceEm(refreshed.expiresIn);
      } catch {
        token.error = SESSION_ERROR.REFRESH_TOKEN;
        return token;
      }

      return reread();
    },
    async session({ session, token }) {
      // Sinaliza para o middleware e para o SessionExpiryProvider que o refresh token
      // morreu — sem isso a sessão continua truthy e o usuário navega um app quebrado.
      if (token.error === SESSION_ERROR.REFRESH_TOKEN) {
        session.error = SESSION_ERROR.REFRESH_TOKEN;
      }

      // @ts-expect-error — extending default session user type
      session.user = { ...session.user, ...sessionUserOf(token) };
      return session;
    },
  },
  events: {
    async signOut(message) {
      const token = 'token' in message ? message.token : null;
      if (!token) return;
      await anotarEncerrada(token);
      try {
        await apiClient.post(
          '/auth/logout',
          { refreshToken: token.refreshToken },
          { headers: visitorIp(await headers()), signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS) },
        );
      } catch (error: unknown) {
        // 401: a API já a tinha encerrado.
        if (error instanceof ApiError && error.statusCode === 401) return;
        console.error('[Auth] a API não encerrou a sessão:', error instanceof Error ? error.message : String(error));
      }
    },
  },
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
  },
};

export const { handlers, signIn, signOut, auth } = NextAuth(config);
