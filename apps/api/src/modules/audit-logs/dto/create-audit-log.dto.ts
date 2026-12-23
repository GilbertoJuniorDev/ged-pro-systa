import type { AuditAction, AuditEntity } from '@ged/types';

export interface CreateAuditLogData {
  readonly usuarioId?: string | null;
  readonly acao: AuditAction;
  readonly entidade?: AuditEntity | null;
  readonly entidadeId?: string | null;
  readonly ipCliente?: string | null;
  readonly userAgent?: string | null;
  readonly dadosAnteriores?: Record<string, unknown> | null;
  readonly dadosNovos?: Record<string, unknown> | null;
}
