import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { JwtPayload, ListagemDto, ListagemResumoDto, PaginaDeItens, PaginatedResult } from '@ged/types';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import type { HttpRequest } from '../../../common/interfaces/http-request.interface';
import { ExigeDepartamento } from '../../acesso/exige-departamento';
import { SomenteGed } from '../../modo-uso/exige-modo-uso.decorator';
import { entregarPdf } from '../entregar-pdf';
import { PaginaNoDepartamentoDto } from '../itens/dto/item-ref.dto';
import { origemDoPedido } from '../origem-do-pedido';
import { ExecutarListagemDto, MontarListagemDto, RecusarListagemDto } from './dto/eliminacao.dto';
import { EliminacaoService } from './eliminacao.service';
import { ExecutarListagemUseCase } from './executar-listagem.use-case';
import { PECAS_DA_LISTAGEM, type PecaDaListagem } from './pdf-da-listagem';

const PECA = new ParseEnumPipe<Record<string, PecaDaListagem>>(Object.fromEntries(PECAS_DA_LISTAGEM.map((peca) => [peca, peca])));

@ApiTags('eliminacao')
@ApiBearerAuth()
@Controller('eliminacao')
@UseGuards(JwtAuthGuard)
@SomenteGed()
export class EliminacaoController {
  constructor(
    private readonly service: EliminacaoService,
    private readonly execucao: ExecutarListagemUseCase,
  ) {}

  @Get('itens')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List what can enter a Listagem de eliminação' })
  listarItens(@Query() query: PaginaNoDepartamentoDto, @CurrentUser() user: JwtPayload): Promise<PaginaDeItens> {
    return this.service.listarItens(query, user);
  }

  @Get('listagens')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List the Listagens de eliminação, newest first' })
  listar(@Query() query: PaginaNoDepartamentoDto, @CurrentUser() user: JwtPayload): Promise<PaginatedResult<ListagemResumoDto>> {
    return this.service.listar(query, user);
  }

  @Post('listagens')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Assemble a Listagem with all the items, or nothing' })
  @ApiResponse({ status: 409, description: 'An item cannot be in a Listagem; see details' })
  montar(@Req() req: HttpRequest, @CurrentUser() user: JwtPayload, @Body() dto: MontarListagemDto): Promise<ListagemDto> {
    return this.service.montar(dto, user, origemDoPedido(req));
  }

  @Get('listagens/:id')
  @ApiOperation({ summary: 'A Listagem, with what this person can do in it' })
  detalhe(@Param('id') id: string, @CurrentUser() user: JwtPayload): Promise<ListagemDto> {
    return this.service.detalhe(id, user);
  }

  @Get('listagens/:id/pdf/:peca')
  @ApiOperation({ summary: 'The Listagem, the Edital or the Termo in PDF' })
  async pdf(
    @Param('id') id: string,
    @Param('peca', PECA) peca: PecaDaListagem,
    @CurrentUser() user: JwtPayload,
  ): Promise<StreamableFile> {
    return entregarPdf(await this.service.pdf(id, peca, user));
  }

  @Post('listagens/:id/aprovar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve it: never who assembled it' })
  aprovar(@Param('id') id: string, @Req() req: HttpRequest, @CurrentUser() user: JwtPayload): Promise<ListagemDto> {
    return this.service.aprovar(id, user, origemDoPedido(req));
  }

  @Post('listagens/:id/recusar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Refuse it, with the reason, and give the items back' })
  recusar(
    @Param('id') id: string,
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Body() dto: RecusarListagemDto,
  ): Promise<ListagemDto> {
    return this.service.recusar(id, dto, user, origemDoPedido(req));
  }

  @Post('listagens/:id/edital')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the Edital: its deadline counts from today' })
  publicarEdital(@Param('id') id: string, @Req() req: HttpRequest, @CurrentUser() user: JwtPayload): Promise<ListagemDto> {
    return this.service.publicarEdital(id, user, origemDoPedido(req));
  }

  @Post('listagens/:id/executar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete the items for good, all or none: never who assembled it' })
  @ApiResponse({ status: 409, description: 'An item changed, or the Edital deadline has not passed; nothing was deleted' })
  executar(
    @Param('id') id: string,
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ExecutarListagemDto,
  ): Promise<ListagemDto> {
    return this.execucao.executar(id, dto, user, origemDoPedido(req));
  }

  @Post('listagens/:id/cancelar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel it and give the items back' })
  cancelar(@Param('id') id: string, @Req() req: HttpRequest, @CurrentUser() user: JwtPayload): Promise<ListagemDto> {
    return this.service.cancelar(id, user, origemDoPedido(req));
  }
}
