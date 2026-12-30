'use client';

import { useSession } from 'next-auth/react';
import type { SessionDepartment } from '@/lib/active-department';

interface AuthSessionUser {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  sub?: string;
  accessToken?: string;
  superAdmin?: boolean;
  departamentoAtivo?: SessionDepartment | null;
  temDepartamentos?: boolean;
  veDepartamentoInativo?: boolean;
}

export function useAuth() {
  const { data: session, status } = useSession();

  const isLoading = status === 'loading';
  const isAuthenticated = status === 'authenticated';
  const user = session?.user as AuthSessionUser | undefined;

  return { session, status, isLoading, isAuthenticated, user };
}
