'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { ROLE } from '@ged/types';
import { apiClient } from '../lib/api-client';
import type { DashboardAdminSummaryDto, DashboardSummaryDto } from '../types';

/** Resumo do Departamento ativo; sem ele, não consulta. */
export function useDashboardSummary(departamentoId: string | undefined) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['dashboard', 'summary', departamentoId],
    queryFn: () =>
      apiClient.get<DashboardSummaryDto>(`/dashboard/summary?departamentoId=${departamentoId}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && departamentoId !== undefined,
    // Quem volta da lista onde resolveu uma pendência precisa ver o número novo.
    refetchOnMount: 'always',
  });
}

export function useDashboardAdminSummary() {
  const { data: session } = useSession();
  const role = session?.user?.role;
  const isPrivileged = role === ROLE.ADMIN || role === ROLE.SUPER_ADMIN;

  return useQuery({
    queryKey: ['dashboard', 'admin-summary'],
    queryFn: () =>
      apiClient.get<DashboardAdminSummaryDto>('/dashboard/admin-summary', {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && isPrivileged,
  });
}
