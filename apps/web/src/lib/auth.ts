import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { NextAuthConfig } from 'next-auth';
import { apiClient } from '@/lib/api-client';
import type { SessionDepartment } from '@/lib/active-department';
import { rememberedDepartmentOf } from '@/lib/last-department';
import { SESSION_ERROR } from '@/lib/session-expiry';
import { isProfileStale, refreshProfile, selectDepartment } from '@/lib/session-profile';
import type { AuthUser } from '@/types';
import type { AuthTokensResponse, MeResponseDto, ModoUso, Role } from '@ged/types';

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
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        try {
          const response = await apiClient.post<AuthTokensResponse>('/auth/login', {
            email: credentials.email,
            password: credentials.password,
            rememberMe: credentials.rememberMe === 'true',
          });

          const meData = await apiClient.get<MeResponseDto>('/auth/me', {
              token: response.accessToken,
            });

          return {
            id: response.user.id,
            email: response.user.email,
            name: response.user.name,
            role: response.user.role as Role,
            accessToken: response.accessToken,
            refreshToken: response.refreshToken,
            expiresIn: response.expiresIn,
            permissoes: meData.permissoes,
            modulos: meData.modulos,
            departamentos: meData.departamentos,
            modoUso: meData.modoUso,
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
        token.role = authUser.role;
        token.permissoes = authUser.permissoes;
        token.modulos = authUser.modulos;
        token.departamentos = authUser.departamentos;
        token.modoUso = authUser.modoUso;
        token.expiresAt = Date.now() + authUser.expiresIn * 1000;
        token.profileCheckedAt = Date.now();
        return selectDepartment(token, authUser.lastDepartmentId);
      }

      if (trigger === 'update') {
        const fresh = await refreshProfile(token);
        const requested = (session as { selectedDepartmentId?: unknown } | null)?.selectedDepartmentId;
        return selectDepartment(fresh, requested);
      }

      const expiresAt = token.expiresAt as number | undefined;
      if (expiresAt && Date.now() < expiresAt) {
        return isProfileStale(token) ? refreshProfile(token) : selectDepartment(token);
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

      return refreshProfile(token);
    },
    async session({ session, token }) {
      // Sinaliza para o middleware e para o SessionExpiryProvider que o refresh token
      // morreu — sem isso a sessão continua truthy e o usuário navega um app quebrado.
      if (token.error === SESSION_ERROR.REFRESH_TOKEN) {
        session.error = SESSION_ERROR.REFRESH_TOKEN;
      }

      session.user = {
        ...session.user,
        // @ts-expect-error — extending default session user type
        sub: token.sub,
        accessToken: token.accessToken as string,
        role: token.role as string,
        permissoes: (token.permissoes ?? []) as string[],
        modulos: (token.modulos ?? []) as string[],
        departamentos: (token.departamentos ?? []) as readonly SessionDepartment[],
        modoUso: token.modoUso as ModoUso | undefined,
        selectedDepartmentId: token.selectedDepartmentId as string | null | undefined,
      };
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
