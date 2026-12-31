'use client';

import { useSession } from 'next-auth/react';
import type { PermissaoDaEmpresa, PermissaoDoDepartamento } from '@ged/types';
import { temPermissaoDaEmpresa } from '@/lib/route-access';
import { usePerfil } from './use-perfil';

/** O que a pessoa conectada pode fazer: as mesmas permissões que a API confere, nunca o papel. */
export function usePermissions() {
  const { data: session } = useSession();
  const { perfil } = usePerfil();
  const user = session?.user;
  const activeId = user?.departamentoAtivo?.id;
  const noAtivo = perfil?.departamentos.find(({ id }) => id === activeId)?.permissoes ?? [];

  return {
    /** Pelo perfil dela no Departamento ativo: muda quando ela troca de departamento. */
    temNoDepartamento: (codigo: PermissaoDoDepartamento): boolean => noAtivo.includes(codigo),
    /** Pelo perfil da empresa, em qualquer departamento. */
    temNaEmpresa: (codigo: PermissaoDaEmpresa): boolean => temPermissaoDaEmpresa(user ?? {}, codigo),
  };
}
