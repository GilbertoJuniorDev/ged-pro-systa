'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { PendenciasDoDepartamentoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';

/**
 * As pendências de cada departamento da pessoa, para a seleção. Contadas de novo a cada visita e a cada
 * volta à aba, e nunca guardadas: o que se mostra é sempre de agora e de quem está na sessão.
 */
export function usePendencias(enabled: boolean) {
  const { data: session } = useSession();
  const usuarioId = session?.user?.id;
  const token = session?.user?.accessToken;

  return useQuery({
    queryKey: ['pendencias', usuarioId],
    queryFn: () => apiClient.get<PendenciasDoDepartamentoDto[]>('/dashboard/pendencias', { token }),
    enabled: enabled && !!token,
    staleTime: 0,
    gcTime: 0,
  });
}
