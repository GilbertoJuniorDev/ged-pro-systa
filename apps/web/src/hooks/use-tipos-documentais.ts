'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  CreateTipoDocumentalInput,
  TipoDocumentalDto,
  UpdateTipoDocumentalInput,
} from '../types';

const QUERY_KEY = ['tipos-documentais'];

function mensagemDeErro(err: unknown, padrao: string): string {
  return err instanceof Error ? err.message : padrao;
}

/** Todos os Tipos documentais (ativos e inativos), por nome. */
export function useTiposDocumentais() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      apiClient.get<TipoDocumentalDto[]>('/tipos-documentais', {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useCreateTipoDocumental() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTipoDocumentalInput) =>
      apiClient.post<TipoDocumentalDto>('/tipos-documentais', payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success('Tipo documental cadastrado');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao cadastrar Tipo documental')),
  });
}

export function useUpdateTipoDocumental() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTipoDocumentalInput }) =>
      apiClient.patch<TipoDocumentalDto>(`/tipos-documentais/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success('Tipo documental atualizado');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao atualizar Tipo documental')),
  });
}

export function useDeleteTipoDocumental() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/tipos-documentais/${id}`, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success('Tipo documental excluído');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao excluir Tipo documental')),
  });
}
