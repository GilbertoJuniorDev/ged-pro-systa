import type { NivelAcesso } from '@ged/database';
import type { AuditAction, AuditEntity } from '@ged/types';

/**
 * De que é o registro. O de um Documento diz sempre o Nível de acesso dele depois do ato: é o que decide
 * quem lê os dados quando o Documento não existe mais (`sigilosos-na-auditoria.ts`).
 */
export type ItemAuditado =
  | { readonly entidade: 'Document'; readonly nivelAcesso: NivelAcesso }
  | { readonly entidade?: Exclude<AuditEntity, 'Document'> | null; readonly nivelAcesso?: undefined };

export type CreateAuditLogData = ItemAuditado & {
  readonly usuarioId?: string | null;
  readonly acao: AuditAction;
  readonly entidadeId?: string | null;
  readonly ipCliente?: string | null;
  readonly userAgent?: string | null;
  readonly dadosAnteriores?: Record<string, unknown> | null;
  readonly dadosNovos?: Record<string, unknown> | null;
};
