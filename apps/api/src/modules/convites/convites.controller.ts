import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { SituacaoDoConviteDto } from '@ged/types';
import { Public } from '../../common/decorators/public.decorator';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ConvitesService } from './convites.service';
import { AceitarConviteDto, CodigoDoConviteDto } from './dto/convite.dto';

// O código vem sempre no corpo: num endereço, ficaria nos logs.
@ApiTags('convites')
@Public()
// Por IP, que uma empresa inteira pode compartilhar.
@Throttle({ default: { limit: 30, ttl: 60000 } })
@Controller('convites')
export class ConvitesController {
  constructor(
    private readonly convites: ConvitesService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Post('verificar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dizer se o link de um Convite ainda vale, sem dizer de quem é' })
  async verificar(@Body() { codigo }: CodigoDoConviteDto): Promise<SituacaoDoConviteDto> {
    return { situacao: await this.convites.situacao(codigo) };
  }

  @Post('aceitar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Aceitar o Convite, criando a própria senha' })
  @ApiResponse({ status: 400, description: 'Convite vencido, usado ou inválido' })
  async aceitar(@Req() req: HttpRequest, @Body() { codigo, senha }: AceitarConviteDto): Promise<void> {
    const usuarioId = await this.convites.aceitar(codigo, senha);
    void this.auditLogsService.log({
      usuarioId,
      acao: 'ACEITAR_CONVITE',
      entidade: 'User',
      entidadeId: usuarioId,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
