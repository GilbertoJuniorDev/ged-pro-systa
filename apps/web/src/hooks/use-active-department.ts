'use client';

import { useAuth } from './use-auth';
import { useAllDepartments } from './use-departments';
import { usePerfil } from './use-perfil';

/**
 * Departamento ativo: única fonte para listas, filtros e cadastros das telas de trabalho.
 *
 * O escolhido vem da sessão e troca pela Tarja; os que a pessoa pode escolher, do perfil dela
 * (`usePerfil`). As telas de trabalho só são montadas com um departamento (ver `DashboardShell`), e
 * são remontadas na troca: nada do anterior fica na tela. Toda lista passa `departmentId` como
 * filtro, que assim entra também na `queryKey`.
 */
export function useActiveDepartment() {
  const { user } = useAuth();
  const { perfil } = usePerfil();
  const department = user?.departamentoAtivo ?? null;

  return {
    department,
    departmentId: department?.id,
    /** Departamentos entre os quais o usuário pode trocar. */
    departments: perfil?.departamentos ?? [],
  };
}

/**
 * Nome de um departamento para exibição, ou `null` se a pessoa não o conhece: a tela decide o que
 * dizer. Quem pode listar todos os departamentos vê também o dos inativos.
 */
export function useDepartmentName(): (id: string | null) => string | null {
  const { data: all } = useAllDepartments();
  const { department, departments } = useActiveDepartment();
  const known = all ?? (departments.length > 0 ? departments : [department]);

  return (id) =>
    id === null ? 'Sem departamento' : (known.find((candidate) => candidate?.id === id)?.nome ?? null);
}
