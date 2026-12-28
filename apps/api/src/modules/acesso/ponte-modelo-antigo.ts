import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ROLE, type User } from '@ged/database';
import { ESCOPO, PERFIL_PRONTO, PERMISSOES, type CodigoPermissao, type Role } from '@ged/types';
import type { IPermissionChecker } from '../../common/guards/permissions.guard';
import { lerAcesso, temEmAlgumDepartamento, temNaEmpresa, type Acesso } from './acesso';

/*
 * PONTE COM O MODELO ANTIGO (spec #79). Temporária: é o único lugar que traduz papéis, permissões
 * e módulos antigos para perfis, e sai inteira no ticket #96.
 *
 * Uma checagem antiga (`@Permissions`, `@Roles`, `user.role`, `hasPermission`) passa por aqui até
 * a sua parte do sistema ser migrada (#84 a #91). Checagem nova não usa a ponte: use `lerAcesso`,
 * `temNaEmpresa` e `temNoDepartamento` (`acesso.ts`).
 */

/** Permissão antiga → a que a substitui. Sem equivalente (LOGS_VIEW, as criadas pela tela): ninguém. */
const PERMISSAO_EQUIVALENTE = new Map<string, CodigoPermissao>([
  ['DOCUMENTS_CREATE', 'PROTOCOLAR'],
  ['DOCUMENTS_EDIT', 'EDITAR_DOCUMENTOS'],
  ['DOCUMENTS_DELETE', 'EXCLUIR'],
  ['DOCUMENTS_APPROVE_DELETE', 'APROVAR_EXCLUSAO'],
  ['DOCUMENTS_CLASSIFY', 'CLASSIFICAR'],
  ['DOCUMENTS_MANAGE_CONFIDENTIALITY', 'GERENCIAR_NIVEL_ACESSO'],
  ['DOSSIES_MANAGE', 'GERENCIAR_DOSSIES'],
  ['ARQUIVOS_MANAGE', 'GERENCIAR_ARQUIVOS'],
  ['DOCUMENT_SERIES_MANAGE', 'GERENCIAR_CLASSIFICACAO'],
  ['SETTINGS_VIEW', 'EDITAR_CONFIGURACOES'],
  ['SETTINGS_EDIT', 'EDITAR_CONFIGURACOES'],
  ['MODO_USO_CHANGE', 'TROCAR_MODO_USO'],
]);

/** Módulo antigo, que só a web confere → a permissão que o abre. */
const MODULO_EQUIVALENTE = new Map<string, CodigoPermissao>([
  ['documentos', 'VISUALIZAR'],
  ['settings', 'EDITAR_CONFIGURACOES'],
]);

const DA_EMPRESA = new Set(PERMISSOES.filter((p) => p.escopo === ESCOPO.EMPRESA).map((p) => p.codigo));

/** Vale no perfil da empresa ou em algum departamento: a checagem antiga não sabe de qual fala. */
function temEmAlgumLugar(acesso: Acesso, codigo: CodigoPermissao): boolean {
  return DA_EMPRESA.has(codigo) ? temNaEmpresa(acesso, codigo) : temEmAlgumDepartamento(acesso, codigo);
}

/** O papel antigo acompanha o perfil Administrador. */
export function papelAntigo({ role, perfilEmpresaId }: Pick<User, 'role' | 'perfilEmpresaId'>): Role {
  if (role === ROLE.SUPER_ADMIN) return ROLE.SUPER_ADMIN;
  return perfilEmpresaId === PERFIL_PRONTO.ADMINISTRADOR ? ROLE.ADMIN : ROLE.VIEWER;
}

export interface PermissoesAntigas {
  readonly permissoes: string[];
  readonly modulos: string[];
}

@Injectable()
export class PonteModeloAntigo implements IPermissionChecker {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async hasPermission(usuarioId: string, permissaoAntiga: string): Promise<boolean> {
    const codigo = PERMISSAO_EQUIVALENTE.get(permissaoAntiga);
    if (codigo === undefined) return false;
    const acesso = await this.acessoDeQuemEstaAtivo(usuarioId);
    return acesso !== null && temEmAlgumLugar(acesso, codigo);
  }

  /** O que as telas ainda não migradas esperam de `GET /auth/me`. */
  async permissoesAntigas(usuarioId: string): Promise<PermissoesAntigas> {
    const acesso = await this.acessoDeQuemEstaAtivo(usuarioId);
    const queValem = (equivalentes: ReadonlyMap<string, CodigoPermissao>): string[] =>
      acesso === null
        ? []
        : [...equivalentes].filter(([, codigo]) => temEmAlgumLugar(acesso, codigo)).map(([nome]) => nome);
    return { permissoes: queValem(PERMISSAO_EQUIVALENTE), modulos: queValem(MODULO_EQUIVALENTE) };
  }

  private async acessoDeQuemEstaAtivo(usuarioId: string): Promise<Acesso | null> {
    const acesso = await lerAcesso(this.dataSource.manager, usuarioId);
    return acesso?.ativo ? acesso : null;
  }
}
