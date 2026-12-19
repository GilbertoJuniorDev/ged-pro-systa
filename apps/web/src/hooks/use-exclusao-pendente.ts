'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type { DocumentDto, RecusarExclusaoInput, SolicitarExclusaoInput } from '../types';

interface PaginatedExclusoesPendentes {
  readonly data: DocumentDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

interface ExclusoesPendentesParams {
  readonly departamentoId?: string;
  /** Junto com `departamentoId`: traz também os Documentos sem departamento. */
  readonly incluirSemDepartamento?: boolean;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
  // Sem a permissão de aprovar exclusão a API recusa a listagem: nem consulta.
  readonly enabled?: boolean;
}

// Pedidos de exclusão (GED) que o usuário pode aprovar ou recusar.
export function useExclusoesPendentes({
  departamentoId,
  incluirSemDepartamento,
  search,
  page,
  limit,
  enabled = true,
}: ExclusoesPendentesParams = {}) {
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
    queryKey: ['exclusoes-pendentes', { departamentoId, incluirSemDepartamento, search, page, limit }],
    queryFn: () =>
      apiClient.get<PaginatedExclusoesPendentes>(
        `/documents/exclusoes-pendentes${query ? `?${query}` : ''}`,
        { token },
      ),
    enabled: !!token && enabled,
  });
}

function useInvalidarExclusao() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
    void queryClient.invalidateQueries({ queryKey: ['exclusoes-pendentes'] });
    void queryClient.invalidateQueries({ queryKey: ['lixeira'] });
  };
}

function mensagemDeErro(err: unknown, padrao: string): string {
  return err instanceof Error ? err.message : padrao;
}

export function useSolicitarExclusao() {
  const { data: session } = useSession();
  const invalidar = useInvalidarExclusao();

  return useMutation({
    mutationFn: ({ id, motivo }: { id: string } & SolicitarExclusaoInput) =>
      apiClient.post<DocumentDto>(`/documents/${id}/pedido-exclusao`, { motivo }, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
      toast.success('Pedido de exclusão enviado para aprovação');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao pedir a exclusão')),
  });
}

export function useAprovarExclusao() {
  const { data: session } = useSession();
  const invalidar = useInvalidarExclusao();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post<void>(`/documents/${id}/pedido-exclusao/aprovar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
      toast.success('Exclusão aprovada: documento enviado para a Lixeira');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao aprovar a exclusão')),
  });
}

export function useRecusarExclusao() {
  const { data: session } = useSession();
  const invalidar = useInvalidarExclusao();

  return useMutation({
    mutationFn: ({ id, motivo }: { id: string } & RecusarExclusaoInput) =>
      apiClient.post<DocumentDto>(`/documents/${id}/pedido-exclusao/recusar`, { motivo }, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
      toast.success('Pedido de exclusão recusado');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao recusar a exclusão')),
  });
}

// Restaurar um documento com Exclusão pendente cancela o pedido.
export function useCancelarPedidoExclusao() {
  const { data: session } = useSession();
  const invalidar = useInvalidarExclusao();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post<DocumentDto>(`/documents/${id}/restaurar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
      toast.success('Pedido de exclusão cancelado');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao cancelar o pedido')),
  });
}
