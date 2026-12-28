'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { ConcessaoDto, PerfilDto } from '@ged/types';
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

/** Quais perfis a pessoa conectada pode dar ou retirar, e o que falta a ela para os demais. */
export function useConcessao() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['perfis', 'concessao'],
    queryFn: () => apiClient.get<ConcessaoDto>('/perfis/concessao', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}
