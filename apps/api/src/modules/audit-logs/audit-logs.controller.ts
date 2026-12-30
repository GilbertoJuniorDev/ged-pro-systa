import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { JwtPayload } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ExigePermissao } from '../acesso/exige-permissao';
import { AuditLogsService } from './audit-logs.service';
import { QueryAuditLogDto } from './dto/query-audit-log.dto';
import {
  AuditLogResponseDto,
  PaginatedAuditLogResponseDto,
} from './dto/audit-log-response.dto';
import { SigilososNaAuditoria } from './sigilosos-na-auditoria';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard)
@ExigePermissao('CONSULTAR_AUDITORIA')
export class AuditLogsController {
  constructor(
    private readonly auditLogsService: AuditLogsService,
    private readonly sigilosos: SigilososNaAuditoria,
  ) {}

  @Get()
  async findAll(
    @Query() query: QueryAuditLogDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedAuditLogResponseDto> {
    const { data, total } = await this.auditLogsService.findAll({
      usuarioId: query.usuarioId,
      acao: query.acao,
      entidade: query.entidade,
      page: query.page,
      limit: query.limit,
    });
    const oculto = await this.sigilosos.ocultos(data, user);

    return new PaginatedAuditLogResponseDto({
      data: data.map((log) => AuditLogResponseDto.de(log, oculto(log))),
      total,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    });
  }
}
