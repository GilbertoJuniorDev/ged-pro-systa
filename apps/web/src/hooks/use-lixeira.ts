'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type { DocumentDto, DocumentoNaLixeiraDto } from '../types';

interface PaginatedLixeira {
  readonly data: DocumentoNaLixeiraDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

interface LixeiraParams {
  readonly departamentoId?: string;
  /** Junto com `departamentoId`: traz também os Documentos sem departamento. */
  readonly incluirSemDepartamento?: boolean;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
  // Sem a permissão de excluir a API recusa a listagem: nem consulta.
  readonly enabled?: boolean;
}

export function useLixeira({
  departamentoId,
  incluirSemDepartamento,
  search,
  page,
  limit,
  enabled = true,
}: LixeiraParams = {}) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  const params = new URLSearchParams();
  if (departamentoId) params.set('departamentoId', departamentoId);
  if (incluirSemDepartamento) params.set('incluirSemDepartamento', 'true');
  if (search) params.set('search', search);
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));
  const query = params.toString();

  return useQuery({
    queryKey: ['lixeira', { departamentoId, incluirSemDepartamento, search, page, limit }],
    queryFn: () =>
      apiClient.get<PaginatedLixeira>(`/documents/lixeira${query ? `?${query}` : ''}`, { token }),
    enabled: !!token && enabled,
  });
}

export function useRestaurarDocumento() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post<DocumentDto>(`/documents/${id}/restaurar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lixeira'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Documento restaurado');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao restaurar documento';
      toast.error(message);
    },
  });
}
