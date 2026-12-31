'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import { avisarDoConvite } from '../lib/aviso-do-convite';
import type { UserDto, UpdateUserPayload } from '../types';

export function useUsers() {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['users'],
    queryFn: () =>
      apiClient.get<UserDto[]>('/users', {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

export function useUpdateUser() {
  const { data: session, update } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserPayload }) =>
      apiClient.patch<UserDto>(`/users/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: async (user) => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Usuário atualizado com sucesso!');
      // Os próprios nome e departamentos aparecem no menu e na Tarja.
      if (user.id === session?.user?.id) await update({ name: user.name });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar usuário';
      toast.error(message);
    },
  });
}

export function useToggleUserActive() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiClient.patch<UserDto>(`/users/${id}/status`, { isActive }, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Status do usuário atualizado!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar status';
      toast.error(message);
    },
  });
}

export function useDeleteUser() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/users/${id}`, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Usuário excluído com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao excluir usuário';
      toast.error(message);
    },
  });
}

export function useReenviarConvite() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post<UserDto>(`/users/${id}/convite`, undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: (user) => avisarDoConvite('O link anterior deixou de valer.', user),
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Erro ao reenviar o Convite');
    },
    // Também na recusa: a pessoa pode ter acabado de aceitar.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}
