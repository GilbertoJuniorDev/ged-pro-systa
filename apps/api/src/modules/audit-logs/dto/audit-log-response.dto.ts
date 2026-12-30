import type { AuditLog } from '@ged/database';
import type { NomesDoRegistro } from '../pessoas-na-auditoria';

export class AuditLogResponseDto {
  readonly id!: string;
  /** De um Documento Sigiloso que a pessoa não pode abrir: vêm só quem, o quê e quando. */
  readonly itemSigiloso!: boolean;
  readonly usuarioId!: string | null;
  readonly usuarioNome!: string | null;
  readonly acao!: string;
  readonly entidade!: string | null;
  readonly entidadeId!: string | null;
  readonly pessoaNome!: string | null;
  readonly ipCliente!: string | null;
  readonly userAgent!: string | null;
  readonly dadosAnteriores!: Record<string, unknown> | null;
  readonly dadosNovos!: Record<string, unknown> | null;
  readonly createdAt!: Date;

  constructor(partial: AuditLogResponseDto) {
    Object.assign(this, partial);
  }

  /**
   * O id do Documento também se oculta: ele diria que dois registros são do mesmo item, e qual, a quem o
   * conhecesse de um link.
   */
  static de(log: AuditLog, itemSigiloso: boolean, { usuarioNome, pessoaNome }: NomesDoRegistro): AuditLogResponseDto {
    return new AuditLogResponseDto({
      id: log.id,
      itemSigiloso,
      usuarioId: log.usuarioId,
      usuarioNome,
      acao: log.acao,
      entidade: log.entidade,
      entidadeId: itemSigiloso ? null : log.entidadeId,
      pessoaNome,
      ipCliente: log.ipCliente,
      userAgent: log.userAgent,
      dadosAnteriores: itemSigiloso ? null : log.dadosAnteriores,
      dadosNovos: itemSigiloso ? null : log.dadosNovos,
      createdAt: log.createdAt,
    });
  }
}

export class PaginatedAuditLogResponseDto {
  readonly data!: AuditLogResponseDto[];
  readonly total!: number;
  readonly page!: number;
  readonly limit!: number;

  constructor(partial: PaginatedAuditLogResponseDto) {
    Object.assign(this, partial);
  }
}
