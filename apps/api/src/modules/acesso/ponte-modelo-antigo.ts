import { ROLE, type User } from '@ged/database';
import { PERFIL_PRONTO, type Role } from '@ged/types';

/*
 * PONTE COM O MODELO ANTIGO (spec #79). Temporária: só traduz o perfil para o papel que `@Roles` e
 * `user.role` ainda leem, e sai no ticket #96. Checagem nova não usa a ponte: as da empresa são
 * `@ExigePermissao`, e as dos itens, `acesso-ao-documento.ts` e `acesso-ao-arquivo-e-dossie.ts`.
 */

/** O papel antigo acompanha o perfil Administrador. */
export function papelAntigo({ role, perfilEmpresaId }: Pick<User, 'role' | 'perfilEmpresaId'>): Role {
  if (role === ROLE.SUPER_ADMIN) return ROLE.SUPER_ADMIN;
  return perfilEmpresaId === PERFIL_PRONTO.ADMINISTRADOR ? ROLE.ADMIN : ROLE.VIEWER;
}
