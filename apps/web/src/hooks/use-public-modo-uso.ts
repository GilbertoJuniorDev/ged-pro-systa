'use client';

import { useQuery } from '@tanstack/react-query';
import type { ModoUso, PublicModoUsoDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';

/**
 * Modo de uso para quem ainda não entrou. Depois do login, use `useModoUso`, que lê a sessão.
 *
 * A busca é do navegador, e não do servidor, de propósito: a tela de login nunca espera por ela,
 * e o limite de pedidos da API conta por visitante. Sem resposta, `undefined`.
 */
export function usePublicModoUso(): ModoUso | undefined {
  const { data } = useQuery({
    queryKey: ['public-modo-uso'],
    queryFn: () => apiClient.get<PublicModoUsoDto>('/public/modo-uso'),
  });
  return data?.modoUso;
}
