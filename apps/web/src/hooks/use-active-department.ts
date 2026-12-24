'use client';

import { findActiveDepartment } from '@/lib/active-department';
import { useAuth } from './use-auth';
import { useDepartments } from './use-departments';
import { isFullAccessRole } from './use-permissions';

/**
 * Departamento ativo: única fonte para listas, filtros e cadastros das telas de trabalho.
 *
 * Vem da sessão e troca pela Tarja. As telas de trabalho só são montadas com um departamento
 * (ver `DashboardShell`), e são remontadas na troca: nada do anterior fica na tela. Toda lista
 * passa `departmentId` como filtro, que assim entra também na `queryKey`.
 */
export function useActiveDepartment() {
  const { user } = useAuth();
  const department = findActiveDepartment(user ?? {});

  return {
    department,
    departmentId: department?.id,
    /** Departamentos entre os quais o usuário pode trocar. */
    departments: user?.departamentos ?? [],
  };
}

/**
 * Nome de um departamento para exibição, ou `null` se a pessoa não o conhece: a tela decide o que
 * dizer. Administradores veem também o dos inativos.
 */
export function useDepartmentName(): (id: string | null) => string | null {
  const { user } = useAuth();
  const { data: all } = useDepartments(isFullAccessRole(user?.role));

  return (id) =>
    id === null
      ? 'Sem departamento'
      : ((all ?? user?.departamentos)?.find((department) => department.id === id)?.nome ?? null);
}
