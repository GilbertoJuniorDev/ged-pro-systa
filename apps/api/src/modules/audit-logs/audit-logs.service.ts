import { Injectable, Logger } from '@nestjs/common';
import { AuditLogsRepository } from './audit-logs.repository';
import type { CreateAuditLogData } from './dto/create-audit-log.dto';
import type { AuditLogFilter, PaginatedAuditLogs } from './audit-logs.repository';

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly auditLogsRepository: AuditLogsRepository) {}

  /**
   * Nunca falha: quem chama já fez o que registra, e quase ninguém espera por aqui. Uma falha solta
   * encerraria o processo da API; ela fica no log, com o que se deixou de registrar.
   */
  async log(data: CreateAuditLogData): Promise<void> {
    try {
      await this.auditLogsRepository.create(data);
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      const oQue = [data.acao, data.entidade, data.entidadeId, `por ${data.usuarioId ?? 'ninguém'}`].join(' ');
      this.logger.error(`A Auditoria não registrou ${oQue}: ${motivo}`);
    }
  }

  findAll(filter: AuditLogFilter): Promise<PaginatedAuditLogs> {
    return this.auditLogsRepository.findAll(filter);
  }

  hasLogsByUser(userId: string): Promise<boolean> {
    return this.auditLogsRepository.hasLogsByUser(userId);
  }
}
