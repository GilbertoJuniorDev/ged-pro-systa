import { MODO_USO, type ModoUso } from '@ged/types';

/*
 * Antes dos perfis, cada pessoa tinha um papel, e as permissões eram dadas uma a uma. Nada disso existe
 * mais: estes nomes servem só para ler os registros daquele tempo.
 */

export const PAPEIS_ANTIGOS: Readonly<Record<string, string>> = {
  ADMIN: 'Admin',
  MANAGER: 'Gerente',
  VIEWER: 'Usuário',
  SUPER_ADMIN: 'Super Admin',
};

const PERMISSOES_ANTIGAS: Readonly<Record<string, string>> = {
  LOGS_VIEW: 'Ver logs do sistema',
  SETTINGS_VIEW: 'Ver configurações',
  SETTINGS_EDIT: 'Editar configurações',
  MODO_USO_CHANGE: 'Trocar modo de uso',
  DOCUMENTS_MANAGE_CONFIDENTIALITY: 'Gerenciar nível de acesso',
  DOCUMENTS_CREATE: 'Protocolar documentos',
  DOCUMENTS_EDIT: 'Editar documentos',
  DOCUMENTS_DELETE: 'Excluir documentos',
  DOCUMENTS_APPROVE_DELETE: 'Aprovar exclusão',
  DOCUMENTS_CLASSIFY: 'Classificar documentos',
  DOSSIES_MANAGE: 'Gerenciar dossiês',
  ARQUIVOS_MANAGE: 'Gerenciar arquivos',
  DOCUMENT_SERIES_MANAGE: 'Gerenciar Plano de Classificação',
};

/** O nome da permissão, com o código; uma desconhecida, que alguém cadastrou, aparece como foi gravada. */
export function permissaoAntiga(codigo: string, modoUso: ModoUso): string {
  if (!Object.hasOwn(PERMISSOES_ANTIGAS, codigo)) return codigo;
  const noRed = modoUso === MODO_USO.RED && codigo === 'DOCUMENT_SERIES_MANAGE';
  return `${noRed ? 'Gerenciar categorias' : PERMISSOES_ANTIGAS[codigo]} (${codigo})`;
}
