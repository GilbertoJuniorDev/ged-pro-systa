'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  ClasseDto,
  PublishTemporalidadeInput,
  TemporalidadeDto,
  UpsertClasseInput,
} from '../types';

export type UpdateClassePayload = Partial<UpsertClasseInput>;

function mensagemDeErro(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function useClasses() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['classes'],
    queryFn: () => apiClient.get<ClasseDto[]>('/classes', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useCreateClasse() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpsertClasseInput) =>
      apiClient.post<ClasseDto>('/classes', payload, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      toast.success('Classe criada com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao criar Classe')),
  });
}

export function useUpdateClasse() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateClassePayload }) =>
      apiClient.patch<ClasseDto>(`/classes/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      toast.success('Classe atualizada com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao atualizar Classe')),
  });
}

export function useDeleteClasse() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/classes/${id}`, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['classes'] });
      toast.success('Classe removida com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao remover Classe')),
  });
}

export function useTemporalidades(classeId: string | null) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['classes', classeId, 'temporalidades'],
    queryFn: () =>
      apiClient.get<TemporalidadeDto[]>(`/classes/${classeId ?? ''}/temporalidades`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!classeId && !!session?.user?.accessToken,
  });
}

export function usePublishTemporalidade() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ classeId, payload }: { classeId: string; payload: PublishTemporalidadeInput }) =>
      apiClient.post<TemporalidadeDto>(`/classes/${classeId}/temporalidades`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (_data, { classeId }) => {
      void queryClient.invalidateQueries({ queryKey: ['classes', classeId, 'temporalidades'] });
      toast.success('Nova versão da Temporalidade publicada!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao publicar Temporalidade')),
  });
}
