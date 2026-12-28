import type { CodigoPermissao } from '@ged/types';
import { temNaEmpresa, temNoDepartamento, type Acesso } from '../../acesso/acesso';

/** Onde o perfil vale para quem o recebe: na empresa ou em um departamento. */
export type Alcance = 'EMPRESA' | { readonly departamentoId: string };

/**
 * A regra de quem concede: só se dá ou se retira um perfil quando se tem todas as permissões dele,
 * no alcance em questão. Devolve as que faltam a quem age; vazia, pode. O Super Admin concede
 * qualquer uma, inclusive "Acessar sigilosos", que ele mesmo não tem.
 */
export function permissoesQueFaltam(
  autor: Acesso,
  permissoes: readonly CodigoPermissao[],
  alcance: Alcance,
): CodigoPermissao[] {
  if (autor.superAdmin) return [];
  return permissoes.filter((codigo) =>
    alcance === 'EMPRESA'
      ? !temNaEmpresa(autor, codigo)
      : !temNoDepartamento(autor, codigo, alcance.departamentoId),
  );
}
