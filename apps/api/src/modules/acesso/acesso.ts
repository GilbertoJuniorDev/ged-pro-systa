import type { EntityManager } from 'typeorm';
import { ROLE, User, UserDepartment } from '@ged/database';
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
  readonly ativo: boolean;
  /** Systa: fora dos perfis. */
  readonly superAdmin: boolean;
  readonly empresa: PerfilRecebido | null;
  /** Por id do departamento. */
  readonly departamentos: ReadonlyMap<string, PerfilRecebido>;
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
  return {
    usuarioId,
    ativo: usuario.isActive,
    superAdmin: usuario.role === ROLE.SUPER_ADMIN,
    empresa: usuario.perfilEmpresa && paraRecebido(usuario.perfilEmpresa),
    departamentos: new Map(vinculos.map((v) => [v.departamentoId, paraRecebido(v.perfil)])),
  };
}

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
