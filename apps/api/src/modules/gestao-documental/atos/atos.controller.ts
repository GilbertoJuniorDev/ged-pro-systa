import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AtoDto, JwtPayload, PaginaDeItens, PaginatedResult } from '@ged/types';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import type { HttpRequest } from '../../../common/interfaces/http-request.interface';
import { ExigeDepartamento } from '../../acesso/exige-departamento';
import { SomenteGed } from '../../modo-uso/exige-modo-uso.decorator';
import { entregarPdf } from '../entregar-pdf';
import { origemDoPedido } from '../origem-do-pedido';
import { AtosService } from './atos.service';
import { QueryAtosDto, QueryItensDoAtoDto, RegistrarAtoDto } from './dto/atos.dto';

@ApiTags('atos')
@ApiBearerAuth()
@Controller('atos')
@UseGuards(JwtAuthGuard)
@SomenteGed()
export class AtosController {
  constructor(private readonly service: AtosService) {}

  @Get()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List the Guias de Transferência or Termos de Recolhimento, newest first' })
  listar(@Query() query: QueryAtosDto, @CurrentUser() user: JwtPayload): Promise<PaginatedResult<AtoDto>> {
    return this.service.listar(query, user);
  }

  @Get('itens')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List what can be transferred, or collected for permanent keeping' })
  listarItens(@Query() query: QueryItensDoAtoDto, @CurrentUser() user: JwtPayload): Promise<PaginaDeItens> {
    return this.service.listarItens(query, user);
  }

  @Post()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Transfer or collect the whole lote, or nothing, and number the Guia or Termo' })
  @ApiResponse({ status: 400, description: 'Before the deadline without a justificativa' })
  @ApiResponse({ status: 409, description: 'An item cannot be in this ato; see details' })
  registrar(@Req() req: HttpRequest, @CurrentUser() user: JwtPayload, @Body() dto: RegistrarAtoDto): Promise<AtoDto> {
    return this.service.registrar(dto, user, origemDoPedido(req));
  }

  @Get(':id/pdf')
  @ApiOperation({ summary: 'The Guia or Termo in PDF, from the copy kept in the ato' })
  async pdf(@Param('id') id: string, @CurrentUser() user: JwtPayload): Promise<StreamableFile> {
    return entregarPdf(await this.service.pdf(id, user));
  }
}
