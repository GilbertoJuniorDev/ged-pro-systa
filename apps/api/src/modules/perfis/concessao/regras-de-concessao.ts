import type { Perfil } from '@ged/database';
import {
  ESCOPO,
  nomeDaPermissao,
  PERFIL_PRONTO,
  permissoesQueImpedem,
  type AcaoNaConta,
  type CodigoPermissao,
  type Escopo,
  type ImpedimentoDeEdicao,
  type ModoUso,
} from '@ged/types';
import { temEmTodosOsDepartamentos, temNaEmpresa, temNoDepartamento, type Acesso } from '../../acesso/acesso';

/** Onde o perfil vale: na empresa, em um departamento ou, ao alterar o próprio perfil, em todos eles. */
export type Alcance = 'EMPRESA' | 'TODOS_OS_DEPARTAMENTOS' | { readonly departamentoId: string };

function tem(autor: Acesso, codigo: CodigoPermissao, alcance: Alcance): boolean {
  if (alcance === 'EMPRESA') return temNaEmpresa(autor, codigo);
  if (alcance === 'TODOS_OS_DEPARTAMENTOS') return temEmTodosOsDepartamentos(autor, codigo);
  return temNoDepartamento(autor, codigo, alcance.departamentoId);
}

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
  return permissoes.filter((codigo) => !tem(autor, codigo, alcance));
}

/** Mudar um perfil do departamento muda o acesso em todos os departamentos em que alguém o tem. */
export const alcanceDeEdicao = (escopo: Escopo): Alcance =>
  escopo === ESCOPO.EMPRESA ? 'EMPRESA' : 'TODOS_OS_DEPARTAMENTOS';

/**
 * Por que `autor` não altera nem remove este perfil; nulo, pode. Falta ainda conferir, com
 * `permissoesQueFaltam`, o perfil como ele vai ficar. `perfil` é o do banco: não use o id do pedido.
 */
export function impedimentoDeEdicao(
  autor: Acesso,
  { id, escopo, permissoes }: Pick<Perfil, 'id' | 'escopo' | 'permissoes'>,
): ImpedimentoDeEdicao | null {
  if (autor.superAdmin) return null;
  if (id === PERFIL_PRONTO.ADMINISTRADOR) return 'SO_SUPER_ADMIN';
  if ([autor.empresa, ...autor.departamentos.values()].some((dele) => dele?.id === id)) return 'PERFIL_PROPRIO';
  return permissoesQueFaltam(autor, permissoes, alcanceDeEdicao(escopo)).length > 0 ? 'FALTAM_PERMISSOES' : null;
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

/** Como as mensagens citam as permissões: pelos nomes da matriz no Modo de uso, entre aspas. */
export const nomesDasPermissoes = (codigos: readonly CodigoPermissao[], modoUso: ModoUso): string =>
  codigos.map((codigo) => `"${nomeDaPermissao(codigo, modoUso)}"`).join(', ');
