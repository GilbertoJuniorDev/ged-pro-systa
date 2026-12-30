import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { TipoDocumental } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ExigePermissao } from '../acesso/exige-permissao';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { TiposDocumentaisService } from './tipos-documentais.service';
import { CreateTipoDocumentalDto } from './dto/create-tipo-documental.dto';
import { UpdateTipoDocumentalDto } from './dto/update-tipo-documental.dto';
import { TipoDocumentalResponseDto } from './dto/tipo-documental-response.dto';

function snapshot(tipo: TipoDocumental): Record<string, unknown> {
  return { id: tipo.id, nome: tipo.nome, descricao: tipo.descricao, isActive: tipo.isActive };
}

// Leitura liberada a todo usuário autenticado (escolher o tipo ao Protocolar); manutenção
// só por quem gerencia Endereçamento e Tipos documentais.
@ApiTags('tipos-documentais')
@ApiBearerAuth()
@Controller('tipos-documentais')
@UseGuards(JwtAuthGuard)
export class TiposDocumentaisController {
  constructor(
    private readonly tiposDocumentaisService: TiposDocumentaisService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar Tipos documentais' })
  @ApiResponse({ status: 200, description: 'Tipos documentais listados' })
  async findAll(): Promise<TipoDocumentalResponseDto[]> {
    const tipos = await this.tiposDocumentaisService.findAll();
    return tipos.map((t) => new TipoDocumentalResponseDto(t));
  }

  @Post()
  @ExigePermissao('GERENCIAR_ENDERECAMENTO_TIPOS')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Cadastrar Tipo documental' })
  @ApiResponse({ status: 201, description: 'Tipo documental cadastrado' })
  @ApiResponse({ status: 409, description: 'Nome já cadastrado' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateTipoDocumentalDto,
  ): Promise<TipoDocumentalResponseDto> {
    const tipo = await this.tiposDocumentaisService.create(dto);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_TIPO_DOCUMENTAL',
      entidade: 'TipoDocumental',
      entidadeId: tipo.id,
      dadosAnteriores: null,
      dadosNovos: snapshot(tipo),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new TipoDocumentalResponseDto(tipo);
  }

  @Patch(':id')
  @ExigePermissao('GERENCIAR_ENDERECAMENTO_TIPOS')
  @ApiOperation({ summary: 'Atualizar ou desativar Tipo documental' })
  @ApiResponse({ status: 200, description: 'Tipo documental atualizado' })
  @ApiResponse({ status: 404, description: 'Tipo documental não encontrado' })
  @ApiResponse({ status: 409, description: 'Nome já cadastrado' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTipoDocumentalDto,
  ): Promise<TipoDocumentalResponseDto> {
    const antes = await this.tiposDocumentaisService.findOne(id);
    const tipo = await this.tiposDocumentaisService.update(id, dto);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_TIPO_DOCUMENTAL',
      entidade: 'TipoDocumental',
      entidadeId: tipo.id,
      dadosAnteriores: snapshot(antes),
      dadosNovos: snapshot(tipo),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new TipoDocumentalResponseDto(tipo);
  }

  @Delete(':id')
  @ExigePermissao('GERENCIAR_ENDERECAMENTO_TIPOS')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Excluir Tipo documental sem uso' })
  @ApiResponse({ status: 204, description: 'Tipo documental excluído' })
  @ApiResponse({ status: 409, description: 'Tipo documental em uso por documentos' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const antes = await this.tiposDocumentaisService.findOne(id);
    await this.tiposDocumentaisService.remove(id);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'EXCLUIR_TIPO_DOCUMENTAL',
      entidade: 'TipoDocumental',
      entidadeId: antes.id,
      dadosAnteriores: snapshot(antes),
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
