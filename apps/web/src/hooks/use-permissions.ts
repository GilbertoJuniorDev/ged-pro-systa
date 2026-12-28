'use client';

import { useSession } from 'next-auth/react';
import { ROLE, type PermissaoDaEmpresa } from '@ged/types';
import { temPermissaoDaEmpresa } from '@/lib/route-access';

export function isFullAccessRole(role?: string): boolean {
  return role === ROLE.ADMIN || role === ROLE.SUPER_ADMIN;
}

export function usePermissions() {
  const { data: session } = useSession();
  const user = session?.user;
  const permissoes = user?.permissoes ?? [];
  const modulos = user?.modulos ?? [];

  function hasPermission(name: string): boolean {
    if (isFullAccessRole(user?.role)) return true;
    return permissoes.includes(name);
  }

  function hasModuleAccess(slug: string): boolean {
    if (isFullAccessRole(user?.role)) return true;
    return modulos.includes(slug);
  }

  /** Pelo perfil da empresa, e não pelo papel: é a mesma permissão que a API confere. */
  function temNaEmpresa(codigo: PermissaoDaEmpresa): boolean {
    return temPermissaoDaEmpresa(user ?? {}, codigo);
  }

  return { permissoes, modulos, hasPermission, hasModuleAccess, temNaEmpresa };
}
