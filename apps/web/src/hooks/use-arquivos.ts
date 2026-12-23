'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  ArquivoDto,
  ArquivoQuery,
  ArquivosIndicadoresDto,
  CreateArquivoInput,
  PaginatedResult,
  ReabrirInput,
  ResponsavelArquivoDto,
  UpdateArquivoInput,
} from '../types';
import { useActiveDepartment } from './use-active-department';

export type CreateArquivoPayload = CreateArquivoInput;
export type UpdateArquivoPayload = UpdateArquivoInput;

function buildQueryString(query: ArquivoQuery): string {
  const params = new URLSearchParams();
  if (query.departamentoId) params.set('departamentoId', query.departamentoId);
  if (query.enderecamentoId) params.set('enderecamentoId', query.enderecamentoId);
  if (query.status) params.set('status', query.status);
  if (query.ano) params.set('ano', String(query.ano));
  if (query.nivelAcesso) params.set('nivelAcesso', query.nivelAcesso.join(','));
  if (query.search) params.set('search', query.search);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useArquivos(query: ArquivoQuery = {}) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['arquivos', query],
    queryFn: () =>
      apiClient.get<PaginatedResult<ArquivoDto>>(`/arquivos${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

// Totais gerais dos mesmos filtros da lista, sem a página.
export function useArquivosIndicadores(query: Omit<ArquivoQuery, 'page' | 'limit'>) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['arquivos', 'indicadores', query],
    queryFn: () =>
      apiClient.get<ArquivosIndicadoresDto>(`/arquivos/indicadores${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
    placeholderData: keepPreviousData,
  });
}

// Arquivos guardados no local e nos sublocais; sem local selecionado não busca.
export function useArquivosNoLocal(enderecamentoId: string | null) {
  const { data: session } = useSession();
  const query: ArquivoQuery = { enderecamentoId: enderecamentoId ?? undefined, limit: 100 };

  return useQuery({
    queryKey: ['arquivos', query],
    queryFn: () =>
      apiClient.get<PaginatedResult<ArquivoDto>>(`/arquivos${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!enderecamentoId,
  });
}

// Usuários ativos que podem responder por um Arquivo (exige ARQUIVOS_MANAGE).
export function useResponsaveisArquivo() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['arquivos', 'responsaveis'],
    queryFn: () =>
      apiClient.get<ResponsavelArquivoDto[]>('/arquivos/responsaveis', {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

/** Um Arquivo, com `dossiesCount` contado no Departamento ativo, como na lista. */
export function useArquivo(id: string | undefined) {
  const { data: session } = useSession();
  const { departmentId } = useActiveDepartment();

  return useQuery({
    queryKey: ['arquivos', 'detail', id, departmentId],
    queryFn: () =>
      apiClient.get<ArquivoDto>(`/arquivos/${id}${buildQueryString({ departamentoId: departmentId })}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!id,
  });
}

export function useCreateArquivo() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateArquivoPayload) =>
      apiClient.post<ArquivoDto>('/arquivos', payload, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      toast.success('Arquivo criado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao criar arquivo';
      toast.error(message);
    },
  });
}

export function useUpdateArquivo() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateArquivoPayload }) =>
      apiClient.patch<ArquivoDto>(`/arquivos/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      // Elevar o nível do arquivo pode elevar dossiês e documentos contidos (cascata).
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Arquivo atualizado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar arquivo';
      toast.error(message);
    },
  });
}

export function useEncerrarArquivo() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.patch<ArquivoDto>(`/arquivos/${id}/encerrar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      // Encerrar/reabrir muda a contagem de prazos e a Situação dos documentos.
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Arquivo encerrado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao encerrar arquivo';
      toast.error(message);
    },
  });
}

export function useReabrirArquivo() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, motivo }: { readonly id: string } & ReabrirInput) =>
      apiClient.patch<ArquivoDto>(`/arquivos/${id}/reabrir`, { motivo } satisfies ReabrirInput, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      // Encerrar/reabrir muda a contagem de prazos e a Situação dos documentos.
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Arquivo reaberto com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao reabrir arquivo';
      toast.error(message);
    },
  });
}

export function useDeleteArquivo() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/arquivos/${id}`, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      toast.success('Arquivo removido com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao remover arquivo';
      toast.error(message);
    },
  });
}
