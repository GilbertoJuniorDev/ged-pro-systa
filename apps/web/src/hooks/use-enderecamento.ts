'use client';

// Endereçamento: locais físicos onde os Arquivos ficam guardados.
// (Não confundir com use-enderecos.ts, que são endereços de pessoas.)
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import type {
  CreateEnderecamentoInput,
  EnderecamentoDto,
  UpdateEnderecamentoInput,
} from '../types';

function mensagemDeErro(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function useEnderecamentos() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['enderecamentos'],
    queryFn: () =>
      apiClient.get<EnderecamentoDto[]>('/enderecamentos', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useCreateEnderecamento() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateEnderecamentoInput) =>
      apiClient.post<EnderecamentoDto>('/enderecamentos', payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['enderecamentos'] });
      toast.success('Local cadastrado com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao cadastrar local')),
  });
}

export function useUpdateEnderecamento() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { readonly id: string; readonly payload: UpdateEnderecamentoInput }) =>
      apiClient.patch<EnderecamentoDto>(`/enderecamentos/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['enderecamentos'] });
      toast.success('Local atualizado com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao atualizar local')),
  });
}

export function useDeleteEnderecamento() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/enderecamentos/${id}`, { token: session?.user?.accessToken }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['enderecamentos'] });
      toast.success('Local removido com sucesso!');
    },
    onError: (err) => toast.error(mensagemDeErro(err, 'Erro ao remover local')),
  });
}
