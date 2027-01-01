export { User } from './entities/user.entity';
export { RefreshToken } from './entities/refresh-token.entity';
export { PasswordResetToken } from './entities/password-reset-token.entity';
export { PhysicalPerson } from './entities/physical-person.entity';
export { Address, ADDRESS_TYPE, type AddressType } from './entities/address.entity';
export { Phone, PHONE_TYPE, type PhoneType } from './entities/phone.entity';
export { Email, EMAIL_TYPE, type EmailType } from './entities/email.entity';
export { Cnae } from './entities/cnae.entity';
export { Perfil } from './entities/perfil.entity';
export { Department } from './entities/department.entity';
export { UserDepartment } from './entities/user-department.entity';
export { AuditLog } from './entities/audit-log.entity';
export { Company, MODO_USO } from './entities/company.entity';
export type { ModoUso } from './entities/company.entity';
export {
  Subscription,
  SUBSCRIPTION_STATUS,
  type SubscriptionStatus,
} from './entities/subscription.entity';
export { SubscriptionPayment } from './entities/subscription-payment.entity';
export { SystemSetting } from './entities/system-setting.entity';
export { AppearanceSetting } from './entities/appearance-setting.entity';
export { PortalAppearance } from './entities/portal-appearance.entity';
export { Classe } from './entities/classe.entity';
export { TipoDocumental } from './entities/tipo-documental.entity';
export { ClasseDepartment } from './entities/classe-department.entity';
export {
  Temporalidade,
  UNIDADE_PRAZO,
  type UnidadePrazo,
  EVENTO_INICIO,
  type EventoInicio,
  DESTINACAO_FINAL,
  type DestinacaoFinal,
} from './entities/temporalidade.entity';
export { Dossie, DOSSIE_STATUS, type DossieStatus } from './entities/dossie.entity';
export {
  Arquivo,
  ARQUIVO_STATUS,
  type ArquivoStatus,
  SUPORTE_ARQUIVO,
  type SuporteArquivo,
} from './entities/arquivo.entity';
export {
  Enderecamento,
  NIVEL_ENDERECAMENTO,
  type NivelEnderecamento,
} from './entities/enderecamento.entity';
export { ArquivoDepartment } from './entities/arquivo-department.entity';
export {
  Document,
  NIVEL_ACESSO,
  type NivelAcesso,
  DOCUMENT_FASE,
  type DocumentFase,
  ORIGEM_DOCUMENTO,
  type OrigemDocumento,
} from './entities/document.entity';
export {
  DocumentLead,
  TIPO_DOCUMENTO,
  type TipoDocumento,
} from './entities/document-lead.entity';
export { DocumentAccessDepartment } from './entities/document-access-department.entity';
export { DocumentAccessUser } from './entities/document-access-user.entity';
export { Avaliacao } from './entities/avaliacao.entity';
export { EnvioParaAvaliacao } from './entities/envio-para-avaliacao.entity';
export { Ato, AtoItem, type DocumentoNoAto } from './entities/ato.entity';
export {
  ListagemEliminacao,
  ListagemItem,
  ListagemDocumento,
} from './entities/listagem-eliminacao.entity';
export { ComissaoMembro } from './entities/comissao-membro.entity';
export { runMigrationsWithLock } from './run-migrations-with-lock';

