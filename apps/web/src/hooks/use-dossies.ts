'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

function buildQueryString(query: DossieQuery): string {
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

export function useDossies(query: DossieQuery = {}, { enabled = true } = {}) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', query],
    queryFn: () =>
      apiClient.get<PaginatedResult<DossieDto>>(`/dossies${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: enabled && !!session?.user?.accessToken,
  });
}

// Totais gerais dos mesmos filtros da lista, sem a página.
export function useDossiesIndicadores(query: Omit<DossieQuery, 'page' | 'limit'>) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dossies', 'indicadores', query],
    queryFn: () =>
      apiClient.get<DossiesIndicadoresDto>(`/dossies/indicadores${buildQueryString(query)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
    placeholderData: keepPreviousData,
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

// Lista simples de dossiês para preencher um Combobox (ex.: formulário de upload, seletor de
// dossiê ao criar/editar arquivo). Embrulha useDossies e desembrulha `.data` — quem consome só
// quer o array, não a paginação.
export function useDossieOptions(departamentoId?: string, search?: string) {
  const query = useDossies({ departamentoId, search, limit: 100 });
  return { ...query, data: query.data?.data };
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
      // O Arquivo mostra quantos Dossiês tem, e só pode ser removido sem nenhum.
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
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
      // O Arquivo mostra quantos Dossiês tem, e só pode ser removido sem nenhum.
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      // Elevar o nível do dossiê pode elevar documentos contidos (cascata).
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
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
    onSuccess: () => {
      // O Arquivo mostra quantos Dossiês tem, e só pode ser removido sem nenhum.
      void queryClient.invalidateQueries({ queryKey: ['arquivos'] });
      void queryClient.invalidateQueries({ queryKey: ['dossies'] });
      toast.success('Dossiê removido com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao remover dossiê';
      toast.error(message);
    },
  });
}

// Encerrar/reabrir muda a contagem de prazos e a Situação dos documentos do Dossiê.
function useInvalidarEncerramento(): () => void {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['dossies'] });
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
  };
}

export function useEncerrarDossie() {
  const { data: session } = useSession();
  const invalidar = useInvalidarEncerramento();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.patch<DossieDto>(`/dossies/${id}/encerrar`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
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
  const invalidar = useInvalidarEncerramento();

  return useMutation({
    mutationFn: ({ id, motivo }: { readonly id: string } & ReabrirInput) =>
      apiClient.patch<DossieDto>(`/dossies/${id}/reabrir`, { motivo } satisfies ReabrirInput, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidar();
      toast.success('Dossiê reaberto com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao reabrir dossiê';
      toast.error(message);
    },
  });
}
