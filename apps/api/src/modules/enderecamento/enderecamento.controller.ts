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
import type { JwtPayload } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EnderecamentoService } from './enderecamento.service';
import type { EnderecamentoRecord } from './interfaces/enderecamento-repository.interface';
import { CreateEnderecamentoDto } from './dto/create-enderecamento.dto';
import { UpdateEnderecamentoDto } from './dto/update-enderecamento.dto';
import { EnderecamentoResponseDto } from './dto/enderecamento-response.dto';

// Quem gere Arquivos gere também os locais onde eles ficam guardados.
const PERMISSAO_GERIR_ENDERECAMENTO = 'ARQUIVOS_MANAGE';

function snapshot(no: EnderecamentoRecord): Record<string, unknown> {
  return { id: no.id, nivel: no.nivel, nome: no.nome, paiId: no.paiId };
}

@ApiTags('enderecamentos')
@ApiBearerAuth()
@Controller('enderecamentos')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
export class EnderecamentoController {
  constructor(
    private readonly enderecamentoService: EnderecamentoService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // Os locais físicos são da instância (não de um departamento): todo usuário autenticado
  // os enxerga para escolher onde guardar um Arquivo.
  @Get()
  @ApiOperation({ summary: 'Listar os locais do Endereçamento' })
  @ApiResponse({ status: 200, description: 'Locais listados (lista plana com paiId)' })
  async findAll(): Promise<EnderecamentoResponseDto[]> {
    const nos = await this.enderecamentoService.findAll();
    return nos.map((no) => new EnderecamentoResponseDto(no));
  }

  @Post()
  @Permissions(PERMISSAO_GERIR_ENDERECAMENTO)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Cadastrar local no Endereçamento' })
  @ApiResponse({ status: 201, description: 'Local cadastrado' })
  @ApiResponse({ status: 400, description: 'Local pai inexistente ou de nível incompatível' })
  @ApiResponse({ status: 409, description: 'Já existe local com esse nome no mesmo pai e nível' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateEnderecamentoDto,
  ): Promise<EnderecamentoResponseDto> {
    const no = await this.enderecamentoService.create(dto);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'CRIAR_ENDERECAMENTO',
      entidade: 'Enderecamento',
      entidadeId: no.id,
      dadosAnteriores: null,
      dadosNovos: snapshot(no),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new EnderecamentoResponseDto(no);
  }

  @Patch(':id')
  @Permissions(PERMISSAO_GERIR_ENDERECAMENTO)
  @ApiOperation({ summary: 'Renomear ou mover local do Endereçamento' })
  @ApiResponse({ status: 200, description: 'Local atualizado' })
  @ApiResponse({ status: 400, description: 'Local pai inexistente ou de nível incompatível' })
  @ApiResponse({ status: 404, description: 'Local não encontrado' })
  @ApiResponse({ status: 409, description: 'Já existe local com esse nome no mesmo pai e nível' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEnderecamentoDto,
  ): Promise<EnderecamentoResponseDto> {
    const before = await this.enderecamentoService.findOne(id);
    const no = await this.enderecamentoService.update(id, dto);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'ATUALIZAR_ENDERECAMENTO',
      entidade: 'Enderecamento',
      entidadeId: id,
      dadosAnteriores: snapshot(before),
      dadosNovos: snapshot(no),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new EnderecamentoResponseDto(no);
  }

  @Delete(':id')
  @Permissions(PERMISSAO_GERIR_ENDERECAMENTO)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover local do Endereçamento' })
  @ApiResponse({ status: 204, description: 'Local removido' })
  @ApiResponse({ status: 404, description: 'Local não encontrado' })
  @ApiResponse({ status: 409, description: 'Local com sublocais ou Arquivos guardados' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const before = await this.enderecamentoService.findOne(id);
    await this.enderecamentoService.remove(id);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'REMOVER_ENDERECAMENTO',
      entidade: 'Enderecamento',
      entidadeId: id,
      dadosAnteriores: snapshot(before),
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
