import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { EnvioParaAvaliacaoDto, JwtPayload, PaginaDeItens } from '@ged/types';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import type { HttpRequest } from '../../../common/interfaces/http-request.interface';
import { ExigeDepartamento } from '../../acesso/exige-departamento';
import { SomenteGed } from '../../modo-uso/exige-modo-uso.decorator';
import { origemDoPedido } from '../origem-do-pedido';
import { AvaliacaoService } from './avaliacao.service';
import { AvaliarDto, EnviarParaAvaliacaoDto, QueryAvaliacaoDto } from './dto/avaliacao.dto';

@ApiTags('avaliacao')
@ApiBearerAuth()
@Controller('avaliacao')
@UseGuards(JwtAuthGuard)
@SomenteGed()
export class AvaliacaoController {
  constructor(private readonly service: AvaliacaoService) {}

  @Get()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List what met its guarda deadlines, or was sent from the Acervo, by aba' })
  @ApiResponse({ status: 403, description: 'Modo RED, no access to the departamento or missing permission' })
  listar(@Query() query: QueryAvaliacaoDto, @CurrentUser() user: JwtPayload): Promise<PaginaDeItens> {
    return this.service.listar(query, user);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Decide one or more items; all or none' })
  @ApiResponse({ status: 400, description: 'Missing justificativa, or a date that is not in the future' })
  @ApiResponse({ status: 409, description: 'An item has not met its deadline, or cannot have this decision; see details' })
  avaliar(@Req() req: HttpRequest, @CurrentUser() user: JwtPayload, @Body() dto: AvaliarDto): Promise<void> {
    return this.service.avaliar(dto, user, origemDoPedido(req));
  }

  @Post('envios')
  @ApiOperation({ summary: 'Send a Documento with an expired Validade to the Avaliação' })
  @ApiResponse({ status: 409, description: 'Validade not expired, or already sent' })
  enviar(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EnviarParaAvaliacaoDto,
  ): Promise<EnvioParaAvaliacaoDto> {
    return this.service.enviar(dto, user, origemDoPedido(req));
  }

  @Delete('envios/:documentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Keep the Documento as it is and take it out of "Enviados para avaliação"' })
  manter(@Req() req: HttpRequest, @CurrentUser() user: JwtPayload, @Param('documentId') documentId: string): Promise<void> {
    return this.service.manter(documentId, user, origemDoPedido(req));
  }
}
