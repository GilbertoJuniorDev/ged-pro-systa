'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  DossieDto,
  DossieQuery,
  DossiesIndicadoresDto,
  NivelAcesso,
  PaginatedResult,
  ReabrirInput,
  UpsertDossieInput,
} from '../types';
import { invalidarAcervo } from './invalidar-acervo';
import { anterioresDoDepartamento, type NoDepartamento } from './no-departamento-ativo';

export type CreateDossiePayload = UpsertDossieInput;

export interface UpdateDossiePayload {
  nome?: string;
  descricao?: string | null;
  isActive?: boolean;
  arquivoId?: string | null;
  classeId?: string;
  nivelAcesso?: NivelAcesso;
  interessadoNome?: string | null;
  interessadoDocumento?: string | null;
}

function buildQueryString(query: Partial<NoDepartamento<DossieQuery>>): string {
  const params = new URLSearchParams();
  if (query.departamentoId) params.set('departamentoId', query.departamentoId);
  if (query.arquivoId) params.set('arquivoId', query.arquivoId);
  if (query.status) params.set('status', query.status);
  if (query.classeId) params.set('classeId', query.classeId);
  if (query.comClasse) params.set('comClasse', 'true');
  if (query.semArquivo) params.set('semArquivo', 'true');
  if (query.search) params.set('search', query.search);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useDossies(query: NoDepartamento<DossieQuery>, { enabled = true } = {}) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', query],
    queryFn: () =>
      apiClient.get<PaginatedResult<DossieDto>>(`/dossies${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: enabled && !!session?.user?.accessToken && !!query.departamentoId,
  });
}

/** Os Dossiês de um Arquivo, seja qual for o departamento dele: não é a lista do Departamento ativo. */
export function useDossiesDoArquivo(arquivoId: string, filtro: Pick<DossieQuery, 'search' | 'page' | 'limit'>) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', 'do-arquivo', arquivoId, filtro],
    queryFn: () =>
      apiClient.get<PaginatedResult<DossieDto>>(`/dossies/do-arquivo/${arquivoId}${buildQueryString(filtro)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

// Totais gerais dos mesmos filtros da lista, sem a página.
export function useDossiesIndicadores(query: NoDepartamento<Omit<DossieQuery, 'page' | 'limit'>>) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', 'indicadores', query],
    queryFn: () =>
      apiClient.get<DossiesIndicadoresDto>(`/dossies/indicadores${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!query.departamentoId,
    placeholderData: anterioresDoDepartamento(query.departamentoId),
  });
}

export function useDossie(id: string | undefined) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', 'detail', id],
    queryFn: () => apiClient.get<DossieDto>(`/dossies/${id}`, { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken && !!id,
  });
}

export function useCreateDossie() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateDossiePayload) =>
      apiClient.post<DossieDto>('/dossies', payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Dossiê criado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao criar dossiê';
      toast.error(message);
    },
  });
}

export function useUpdateDossie() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateDossiePayload }) =>
      apiClient.patch<DossieDto>(`/dossies/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Dossiê atualizado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar dossiê';
      toast.error(message);
    },
  });
}

export function useDeleteDossie() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/dossies/${id}`, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (_data, id) => {
      invalidarAcervo(queryClient, id);
      toast.success('Dossiê removido com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao remover dossiê';
      toast.error(message);
    },
  });
}

export function useEncerrarDossie() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.patch<DossieDto>(`/dossies/${id}/encerrar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Dossiê encerrado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao encerrar dossiê';
      toast.error(message);
    },
  });
}

export function useReabrirDossie() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, motivo }: { readonly id: string } & ReabrirInput) =>
      apiClient.patch<DossieDto>(`/dossies/${id}/reabrir`, { motivo } satisfies ReabrirInput, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Dossiê reaberto com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao reabrir dossiê';
      toast.error(message);
    },
  });
}
