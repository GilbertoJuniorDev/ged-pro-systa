'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { PerfilDto } from '@ged/types';
import { apiClient } from '../lib/api-client';

/** Todos os perfis, da empresa e do departamento, por nome. */
export function usePerfis() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['perfis'],
    queryFn: () => apiClient.get<PerfilDto[]>('/perfis', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}
