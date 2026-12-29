import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ROLE, type User } from '@ged/database';
import { PERFIL_PRONTO, type CodigoPermissao, type Role } from '@ged/types';
import type { IPermissionChecker } from '../../common/guards/permissions.guard';
import { lerAcesso, temEmAlgumDepartamento } from './acesso';

/*
 * PONTE COM O MODELO ANTIGO (spec #79). Temporária: é o único lugar que traduz papéis e
 * permissões antigos para perfis, e sai inteira no ticket #96.
 *
 * Uma checagem antiga (`@Permissions`, `@Roles`, `user.role`, `hasPermission`) passa por aqui até
 * a sua parte do sistema ser migrada; faltam as dos Arquivos e Dossiês (#89). Vale em qualquer
 * departamento, porque a antiga não sabe de qual fala. As da empresa e as dos Documentos já saíram
 * daqui: use `@ExigePermissao` e `acesso-ao-documento.ts`. Checagem nova não usa a ponte.
 */

/** Permissão antiga → a que a substitui. Sem equivalente (LOGS_VIEW, as criadas pela tela): ninguém. */
const PERMISSAO_EQUIVALENTE = new Map<string, CodigoPermissao>([
  ['DOCUMENTS_MANAGE_CONFIDENTIALITY', 'GERENCIAR_NIVEL_ACESSO'],
  ['DOSSIES_MANAGE', 'GERENCIAR_DOSSIES'],
  ['ARQUIVOS_MANAGE', 'GERENCIAR_ARQUIVOS'],
]);

/** O papel antigo acompanha o perfil Administrador. */
export function papelAntigo({ role, perfilEmpresaId }: Pick<User, 'role' | 'perfilEmpresaId'>): Role {
  if (role === ROLE.SUPER_ADMIN) return ROLE.SUPER_ADMIN;
  return perfilEmpresaId === PERFIL_PRONTO.ADMINISTRADOR ? ROLE.ADMIN : ROLE.VIEWER;
}

@Injectable()
export class PonteModeloAntigo implements IPermissionChecker {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async hasPermission(usuarioId: string, permissaoAntiga: string): Promise<boolean> {
    const codigo = PERMISSAO_EQUIVALENTE.get(permissaoAntiga);
    if (codigo === undefined) return false;
    const acesso = await lerAcesso(this.dataSource.manager, usuarioId);
    return acesso?.ativo === true && temEmAlgumDepartamento(acesso, codigo);
  }
}
