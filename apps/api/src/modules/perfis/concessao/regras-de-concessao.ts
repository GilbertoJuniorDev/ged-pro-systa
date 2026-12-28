import { PERMISSOES, permissoesQueImpedem, type AcaoNaConta, type CodigoPermissao } from '@ged/types';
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

/**
 * Desativar, reativar ou excluir uma conta tira ou devolve todos os perfis dela de uma vez: exige o
 * mesmo que retirar cada um, salvo o que `permissoesQueImpedem` dispensa. Devolve as permissões que
 * faltam, sem repetir.
 */
export function permissoesQueFaltamParaAgirNaConta(
  acao: AcaoNaConta,
  autor: Acesso,
  alvo: Acesso,
): readonly CodigoPermissao[] {
  const daEmpresa = permissoesQueFaltam(autor, alvo.empresa?.permissoes ?? [], 'EMPRESA');
  const dosDepartamentos = [...alvo.departamentos].flatMap(([departamentoId, { permissoes }]) =>
    permissoesQueFaltam(autor, permissoes, { departamentoId }),
  );
  return permissoesQueImpedem(acao, [...new Set([...daEmpresa, ...dosDepartamentos])]);
}

/** Como as mensagens citam as permissões: pelos nomes da matriz, entre aspas. */
export const nomesDasPermissoes = (codigos: readonly CodigoPermissao[]): string =>
  codigos.map((codigo) => `"${PERMISSOES.find((p) => p.codigo === codigo)?.rotulo ?? codigo}"`).join(', ');
