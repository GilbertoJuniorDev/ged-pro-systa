import type { AuditAction, AuditEntity } from '@ged/types';

/** O que cada ação gravada pela API quer dizer. Uma ação nova lá não compila aqui sem nome. */
const ACOES: Readonly<Record<AuditAction, string>> = {
  LOGIN: 'Entrou no sistema',
  LOGOUT: 'Saiu do sistema',
  CRIAR_USUARIO: 'Criou usuário',
  ATUALIZAR_USUARIO: 'Alterou usuário',
  DELETAR_USUARIO: 'Excluiu usuário',
  REENVIAR_CONVITE: 'Reenviou Convite a usuário',
  ACEITAR_CONVITE: 'Aceitou o Convite e criou a senha',
  CONCEDER_PERFIL: 'Deu perfil a usuário',
  TROCAR_PERFIL: 'Trocou perfil de usuário',
  RETIRAR_PERFIL: 'Retirou perfil de usuário',
  CRIAR_PERFIL: 'Criou perfil',
  ATUALIZAR_PERFIL: 'Alterou perfil',
  REMOVER_PERFIL: 'Removeu perfil',
  CRIAR_DEPARTAMENTO: 'Criou departamento',
  ATUALIZAR_DEPARTAMENTO: 'Alterou departamento',
  DELETAR_DEPARTAMENTO: 'Removeu departamento',
  CRIAR_DOCUMENTO: 'Protocolou Documento',
  ATUALIZAR_DOCUMENTO: 'Alterou Documento',
  CLASSIFICAR_DOCUMENTO: 'Classificou Documento',
  TRANSFERIR_DOCUMENTO: 'Transferiu Documento para a Fase Intermediária',
  RECOLHER_DOCUMENTO: 'Recolheu Documento para a Fase Permanente',
  ADOTAR_TEMPORALIDADE_VIGENTE: 'Adotou a Temporalidade vigente no Documento',
  EXCLUIR_DOCUMENTO: 'Enviou Documento à Lixeira',
  RESTAURAR_DOCUMENTO: 'Restaurou Documento da Lixeira',
  PURGAR_DOCUMENTO: 'Apagou Documento de vez da Lixeira',
  SOLICITAR_EXCLUSAO_DOCUMENTO: 'Pediu a exclusão de Documento',
  APROVAR_EXCLUSAO_DOCUMENTO: 'Aprovou a exclusão de Documento',
  RECUSAR_EXCLUSAO_DOCUMENTO: 'Recusou a exclusão de Documento',
  CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO: 'Cancelou o pedido de exclusão de Documento',
  CRIAR_DOSSIE: 'Criou Dossiê',
  ATUALIZAR_DOSSIE: 'Alterou Dossiê',
  CLASSIFICAR_DOSSIE: 'Classificou Dossiê',
  ENCERRAR_DOSSIE: 'Encerrou Dossiê',
  REABRIR_DOSSIE: 'Reabriu Dossiê',
  DELETAR_DOSSIE: 'Removeu Dossiê',
  CRIAR_ARQUIVO: 'Criou Arquivo',
  ATUALIZAR_ARQUIVO: 'Alterou Arquivo',
  ENCERRAR_ARQUIVO: 'Encerrou Arquivo',
  REABRIR_ARQUIVO: 'Reabriu Arquivo',
  REMOVER_ARQUIVO: 'Removeu Arquivo',
  ELEVAR_NIVEL_ACESSO_EM_CASCATA: 'Elevou o Nível de acesso em cascata',
  CRIAR_ENDERECAMENTO: 'Criou local no Endereçamento',
  ATUALIZAR_ENDERECAMENTO: 'Alterou local no Endereçamento',
  REMOVER_ENDERECAMENTO: 'Removeu local do Endereçamento',
  CRIAR_CLASSE: 'Criou Classe',
  ATUALIZAR_CLASSE: 'Alterou Classe',
  DELETAR_CLASSE: 'Removeu Classe',
  PUBLICAR_TEMPORALIDADE: 'Publicou versão da Temporalidade',
  CRIAR_TIPO_DOCUMENTAL: 'Criou Tipo documental',
  ATUALIZAR_TIPO_DOCUMENTAL: 'Alterou Tipo documental',
  EXCLUIR_TIPO_DOCUMENTAL: 'Excluiu Tipo documental',
  TROCAR_MODO_USO: 'Trocou o Modo de uso',
  'company.created': 'Cadastrou a empresa',
  'company.updated': 'Alterou dados da empresa',
  'company.address.created': 'Incluiu endereço da empresa',
  'company.address.updated': 'Alterou endereço da empresa',
  'company.address.deleted': 'Removeu endereço da empresa',
  'company.phone.created': 'Incluiu telefone da empresa',
  'company.phone.updated': 'Alterou telefone da empresa',
  'company.phone.deleted': 'Removeu telefone da empresa',
  'company.email.created': 'Incluiu e-mail da empresa',
  'company.email.updated': 'Alterou e-mail da empresa',
  'company.email.deleted': 'Removeu e-mail da empresa',
  'company.cnae.created': 'Incluiu CNAE da empresa',
  'company.cnae.updated': 'Alterou CNAE da empresa',
  'company.cnae.deleted': 'Removeu CNAE da empresa',
  'subscription.created': 'Cadastrou a assinatura',
  'subscription.updated': 'Alterou a assinatura',
  'subscription.payment_recorded': 'Registrou pagamento da assinatura',
  'subscription.status_changed': 'Alterou a situação da assinatura',
  'system_appearance.colors_updated': 'Alterou cores do Sistema',
  'system_appearance.logo_updated': 'Alterou Logo do Sistema',
  'system_appearance.logo_removed': 'Removeu Logo do Sistema',
  'portal_appearance.updated': 'Alterou cores e textos do Portal',
  'portal_appearance.logo_updated': 'Alterou Logo do Portal',
  'portal_appearance.logo_removed': 'Removeu Logo do Portal',
  ATUALIZAR_CONFIGURACAO: 'Alterou configuração do sistema',
};

/** Nomes que versões antigas gravaram e que continuam nos registros delas. */
const ACOES_ANTIGAS: Readonly<Record<string, string>> = {
  ASSIGN_PERMISSION: 'Deu permissão a usuário',
  REVOKE_PERMISSION: 'Retirou permissão de usuário',
  CREATE_PERMISSION: 'Criou permissão',
  UPDATE_PERMISSION: 'Alterou permissão',
  DELETE_PERMISSION: 'Removeu permissão',
  ATRIBUIR_PERMISSAO: 'Deu permissão a usuário',
  REVOGAR_PERMISSAO: 'Retirou permissão de usuário',
  CRIAR_PERMISSAO: 'Criou permissão',
  ATUALIZAR_PERMISSAO: 'Alterou permissão',
  DELETAR_PERMISSAO: 'Removeu permissão',
  DELETAR_DOCUMENTO: 'Excluiu Documento',
  CRIAR_SERIE: 'Criou série documental',
  ATUALIZAR_SERIE: 'Alterou série documental',
  DELETAR_SERIE: 'Removeu série documental',
};

const ITENS: Readonly<Record<AuditEntity, string>> = {
  User: 'Usuário',
  Perfil: 'Perfil',
  Department: 'Departamento',
  Document: 'Documento',
  Dossie: 'Dossiê',
  Arquivo: 'Arquivo',
  Enderecamento: 'Endereçamento',
  Classe: 'Classe',
  Temporalidade: 'Temporalidade',
  TipoDocumental: 'Tipo documental',
  company: 'Empresa',
  address: 'Endereço da empresa',
  phone: 'Telefone da empresa',
  email: 'E-mail da empresa',
  cnae: 'CNAE da empresa',
  subscription: 'Assinatura',
  appearance_settings: 'Aparência do Sistema',
  portal_appearances: 'Aparência do Portal',
  SystemSetting: 'Configuração do sistema',
};

const ITENS_ANTIGOS: Readonly<Record<string, string>> = {
  UserPermission: 'Permissão de usuário',
  Permission: 'Permissão',
  Permissao: 'Permissão',
  UsuarioPermissao: 'Permissão de usuário',
  DocumentSeries: 'Série documental',
};

const TODAS_AS_ACOES: Readonly<Record<string, string>> = { ...ACOES, ...ACOES_ANTIGAS };
const TODOS_OS_ITENS: Readonly<Record<string, string>> = { ...ITENS, ...ITENS_ANTIGOS };

/** A ação em português. Sem tradução, o nome original aparece, com uma leitura dele antes. */
export function acaoLabel(acao: string): string {
  if (Object.hasOwn(TODAS_AS_ACOES, acao)) return TODAS_AS_ACOES[acao];
  const texto = acao.replace(/[._\s]+/g, ' ').trim().toLowerCase();
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} (${acao})`;
}

/** O tipo de item em português ou, sem tradução, o nome original. */
export function itemLabel(entidade: string): string {
  return Object.hasOwn(TODOS_OS_ITENS, entidade) ? TODOS_OS_ITENS[entidade] : entidade;
}
