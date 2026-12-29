import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { NextAuthConfig } from 'next-auth';
import { apiClient } from '@/lib/api-client';
import { rememberedDepartmentOf } from '@/lib/last-department';
import { fetchPerfil } from '@/lib/perfil';
import { SESSION_ERROR } from '@/lib/session-expiry';
import { applyProfile, isProfileStale, refreshProfile, sessionUserOf, updateSession } from '@/lib/session-profile';
import type { AuthUser } from '@/types';
import type { AuthTokensResponse, Role } from '@ged/types';

/**
 * O IP que o proxy anotou, repassado à API: sem isso, todo login sai com o endereço deste servidor.
 * Quanto do cabeçalho vale, a API decide (`TRUST_PROXY`).
 */
function visitorIp(request: Request): Record<string, string> {
  const forwardedFor = request.headers.get('x-forwarded-for');
  return forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {};
}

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
            { headers: visitorIp(request) },
          );

          return {
            id: response.user.id,
            email: response.user.email,
            name: response.user.name,
            role: response.user.role as Role,
            accessToken: response.accessToken,
            refreshToken: response.refreshToken,
            expiresIn: response.expiresIn,
            perfil: await fetchPerfil(response.accessToken),
            lastDepartmentId: rememberedDepartmentOf(credentials.lastDepartments, response.user.id),
          } satisfies AuthUser;
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          console.error('[Auth] authorize failed — verifique se a API está acessível:', message);
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (trigger === 'signIn' && user) {
        const authUser = user as AuthUser;
        token.accessToken = authUser.accessToken;
        token.refreshToken = authUser.refreshToken;
        token.expiresAt = Date.now() + authUser.expiresIn * 1000;
        return applyProfile(token, authUser.perfil, authUser.lastDepartmentId);
      }

      // Vale também para a tela que pede uma mudança: com o acesso vencido, a API não a confirmaria.
      const reread = () => (trigger === 'update' ? updateSession(token, session) : refreshProfile(token));

      const expiresAt = token.expiresAt as number | undefined;
      if (expiresAt && Date.now() < expiresAt) {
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
        token.expiresAt = Date.now() + refreshed.expiresIn * 1000;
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
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
  },
};

export const { handlers, signIn, signOut, auth } = NextAuth(config);
