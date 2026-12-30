import type { EntityManager } from 'typeorm';
import { Department, User, UserDepartment } from '@ged/database';
import type { CodigoPermissao } from '@ged/types';

/** Um perfil que a pessoa tem, com o que ele permite. */
export interface PerfilRecebido {
  readonly id: string;
  readonly nome: string;
  readonly permissoes: readonly CodigoPermissao[];
}

/** O que uma pessoa pode fazer agora: seus perfis, lidos do banco e nunca do token (ADR 0006). */
export interface Acesso {
  readonly usuarioId: string;
  /** Pode entrar: conta ativa e com o Convite aceito. */
  readonly ativo: boolean;
  /** Systa: fora dos perfis. */
  readonly superAdmin: boolean;
  readonly empresa: PerfilRecebido | null;
  /** Por id do departamento. */
  readonly departamentos: ReadonlyMap<string, PerfilRecebido>;
  /** Por id. O que eles guardam se vê como antes, e ninguém o altera nem manda nada para eles. */
  readonly departamentosInativos: ReadonlySet<string>;
  /**
   * O Departamento ativo, informado pela tela e já conferido. Só o Documento sem departamento o usa: o
   * autor age nele com o perfil que tem aqui.
   */
  readonly departamentoAtivoId?: string;
}

const paraRecebido = ({ id, nome, permissoes }: PerfilRecebido): PerfilRecebido => ({ id, nome, permissoes });

/** Nulo: a pessoa não existe. Dentro de uma transação, passe o `manager` dela. */
export async function lerAcesso(manager: EntityManager, usuarioId: string): Promise<Acesso | null> {
  const usuario = await manager.findOne(User, {
    where: { id: usuarioId },
    relations: { perfilEmpresa: true },
  });
  if (!usuario) return null;
  const vinculos = await manager.find(UserDepartment, {
    where: { usuarioId },
    relations: { perfil: true },
  });
  const inativos = await manager.find(Department, { where: { isActive: false }, select: { id: true } });
  return {
    usuarioId,
    ativo: usuario.isActive && !usuario.convitePendente,
    superAdmin: usuario.superAdmin,
    empresa: usuario.perfilEmpresa && paraRecebido(usuario.perfilEmpresa),
    departamentos: new Map(vinculos.map((v) => [v.departamentoId, paraRecebido(v.perfil)])),
    departamentosInativos: new Set(inativos.map(({ id }) => id)),
  };
}

export const RECUSA_SO_LEITURA = 'O departamento está inativo: o que ele guarda é só para leitura';
export const RECUSA_DE_ITEM_NOVO = 'Este departamento está inativo e não recebe itens';

export const estaInativo = (acesso: Acesso, departamentoId: string | null): boolean =>
  !!departamentoId && acesso.departamentosInativos.has(departamentoId.toLowerCase());

// "Acessar todos os departamentos" equivale a ter todas as permissões do departamento em todos
// eles, menos "Acessar sigilosos". O Super Admin também.
export function temEmTodosOsDepartamentos(acesso: Acesso, codigo: CodigoPermissao): boolean {
  return (
    codigo !== 'ACESSAR_SIGILOSOS' &&
    (acesso.superAdmin || (acesso.empresa?.permissoes.includes('ACESSAR_TODOS_DEPARTAMENTOS') ?? false))
  );
}

export function temNaEmpresa(acesso: Acesso, codigo: CodigoPermissao): boolean {
  return acesso.superAdmin || (acesso.empresa?.permissoes.includes(codigo) ?? false);
}

export function temNoDepartamento(
  acesso: Acesso,
  codigo: CodigoPermissao,
  departamentoId: string,
): boolean {
  return (
    temEmTodosOsDepartamentos(acesso, codigo) ||
    (acesso.departamentos.get(departamentoId)?.permissoes.includes(codigo) ?? false)
  );
}

/** O que vale para um Documento sem departamento: o perfil no Departamento ativo, ou acessar todos. */
export function temNoDepartamentoAtivo(acesso: Acesso, codigo: CodigoPermissao): boolean {
  const { departamentoAtivoId } = acesso;
  if (departamentoAtivoId === undefined) return temEmTodosOsDepartamentos(acesso, codigo);
  return temNoDepartamento(acesso, codigo, departamentoAtivoId);
}

export function temEmAlgumDepartamento(acesso: Acesso, codigo: CodigoPermissao): boolean {
  return (
    temEmTodosOsDepartamentos(acesso, codigo) ||
    [...acesso.departamentos.values()].some((perfil) => perfil.permissoes.includes(codigo))
  );
}

/** Só pelos perfis de departamento. Confira antes `temEmTodosOsDepartamentos`. */
export function departamentosEmQueTem(acesso: Acesso, codigo: CodigoPermissao): string[] {
  return [...acesso.departamentos].flatMap(([id, perfil]) => (perfil.permissoes.includes(codigo) ? [id] : []));
}

/**
 * Em SQL, quem alcança um dos departamentos do parâmetro: tem perfil em um deles ou, pelo perfil da empresa,
 * acessa todos. `usuario` é o alias da tabela de usuários.
 */
export const alcancaUmDosDepartamentosSql = (usuario: string, parametro: string): string => `(
  EXISTS (
    SELECT 1 FROM user_departments ud
    WHERE ud.usuario_id = ${usuario}.id AND ud.departamento_id = ANY(:${parametro})
  )
  OR EXISTS (
    SELECT 1 FROM perfis p
    WHERE p.id = ${usuario}.perfil_empresa_id AND 'ACESSAR_TODOS_DEPARTAMENTOS' = ANY(p.permissoes)
  )
)`;

/** Os departamentos em que a pessoa vê o que há. Nulo: todos. */
export function departamentosQueVe(acesso: Acesso): readonly string[] | null {
  return temEmTodosOsDepartamentos(acesso, 'VISUALIZAR') ? null : departamentosEmQueTem(acesso, 'VISUALIZAR');
}
