'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import { fetchDepartmentDetails, type DepartmentDetails } from '../lib/department-details';
import { useAuth } from './use-auth';
import type { DepartmentDto, DepartmentListItemDto, UpsertDepartmentInput } from '../types';

export type CreateDepartmentPayload = UpsertDepartmentInput;

export type UpdateDepartmentPayload = Partial<UpsertDepartmentInput>;

/**
 * Depois de gravar: relê as consultas (a lista e os ícones da Tarja) e a sessão, de onde vêm os
 * nomes e os departamentos disponíveis. Sem isso, a mudança só apareceria na próxima releitura.
 */
function useRefreshDepartments(): () => void {
  const { update } = useSession();
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['departments'] });
    void update({});
  };
}

export function useDepartments(enabled: boolean = true) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['departments'],
    queryFn: () =>
      apiClient.get<DepartmentListItemDto[]>('/departments', {
        token: session?.user?.accessToken,
      }),
    enabled: enabled && !!session?.user?.accessToken,
  });
}

/**
 * Sigla, ícone e cor dos departamentos do usuário, por id: uma consulta só para todas as telas.
 * Enquanto carrega, ou se falhar, não há detalhes, e `DepartmentIcon` mostra o ícone neutro.
 */
export function useDepartmentDetails(): (id: string | undefined) => DepartmentDetails | undefined {
  const { user } = useAuth();
  const { data } = useQuery({
    // Sob 'departments': quem grava um departamento já relê esta consulta também.
    queryKey: ['departments', 'mine', user?.sub],
    queryFn: ({ signal }) => fetchDepartmentDetails(user?.accessToken, signal),
    enabled: !!user?.accessToken,
  });

  return (id) => data?.find((department) => department.id === id);
}

export function useCreateDepartment() {
  const { data: session } = useSession();
  const refresh = useRefreshDepartments();

  return useMutation({
    mutationFn: (payload: CreateDepartmentPayload) =>
      apiClient.post<DepartmentDto>('/departments', payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      refresh();
      toast.success('Departamento criado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao criar departamento';
      toast.error(message);
    },
  });
}

export function useUpdateDepartment() {
  const { data: session } = useSession();
  const refresh = useRefreshDepartments();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateDepartmentPayload }) =>
      apiClient.patch<DepartmentDto>(`/departments/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      refresh();
      toast.success('Departamento atualizado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar departamento';
      toast.error(message);
    },
  });
}

export function useDeleteDepartment() {
  const { data: session } = useSession();
  const refresh = useRefreshDepartments();

  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<void>(`/departments/${id}`, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      refresh();
      toast.success('Departamento removido com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao remover departamento';
      toast.error(message);
    },
  });
}
