'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import type { PendenciasDoDepartamentoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';

const ehContagem = (valor: unknown): boolean => valor === null || typeof valor === 'number';

function ehLinha(linha: unknown): linha is PendenciasDoDepartamentoDto {
  const { departamentoId, vencidos, paraClassificar } = (linha ?? {}) as Readonly<Record<string, unknown>>;
  return typeof departamentoId === 'string' && ehContagem(vencidos) && ehContagem(paraClassificar);
}

/** Uma resposta que não traz contagens é uma falha: a escolha do departamento não depende delas. */
async function lerPendencias(token: string | undefined): Promise<PendenciasDoDepartamentoDto[]> {
  const resposta: unknown = await apiClient.get('/dashboard/pendencias', { token });
  if (!Array.isArray(resposta) || !resposta.every(ehLinha)) throw new Error('Resposta inesperada das pendências');
  return resposta;
}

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
    queryFn: () => lerPendencias(token),
    enabled: enabled && !!token,
    staleTime: 0,
    gcTime: 0,
  });
}
