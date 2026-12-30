import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { PessoasNaAuditoria } from './pessoas-na-auditoria';
import { SigilososNaAuditoria } from './sigilosos-na-auditoria';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('audit-logs')
@UseGuards(JwtAuthGuard)
@ExigePermissao('CONSULTAR_AUDITORIA')
export class AuditLogsController {
  constructor(
    private readonly auditLogsService: AuditLogsService,
    private readonly sigilosos: SigilososNaAuditoria,
    private readonly pessoas: PessoasNaAuditoria,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Consultar a Auditoria, com filtros e página' })
  @ApiResponse({ status: 200, description: 'Registros; os de um item sigiloso que a pessoa não pode abrir vêm sem o item e sem os dados' })
  @ApiResponse({ status: 403, description: 'Falta a permissão "Consultar Auditoria"' })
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
    const [oculto, nomes] = await Promise.all([this.sigilosos.ocultos(data, user), this.pessoas.nomes(data)]);

    return new PaginatedAuditLogResponseDto({
      data: data.map((log) => AuditLogResponseDto.de(log, oculto(log), nomes(log))),
      total,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    });
  }
}
