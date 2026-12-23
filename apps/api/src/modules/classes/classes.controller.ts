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
  Query,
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
import { SomenteGed } from '../modo-uso/exige-modo-uso.decorator';
import { ClassesService, type ClasseView } from './classes.service';
import { TemporalidadesService } from './temporalidades.service';
import { CreateClasseDto } from './dto/create-classe.dto';
import { UpdateClasseDto } from './dto/update-classe.dto';
import { QueryClasseDto } from './dto/query-classe.dto';
import { ClasseResponseDto } from './dto/classe-response.dto';
import { PublishTemporalidadeDto } from './dto/publish-temporalidade.dto';
import { TemporalidadeResponseDto } from './dto/temporalidade-response.dto';

// No RED a Classe é categoria opcional; a Temporalidade só existe no GED.
// Permissão gravada no banco pelo nome; o nome legado é mantido (ADR 0003).
const PERMISSAO_GERIR_PLANO = 'DOCUMENT_SERIES_MANAGE';

function snapshot(classe: ClasseView): Record<string, unknown> {
  return {
    id: classe.id,
    codigo: classe.codigo,
    nome: classe.nome,
    descricao: classe.descricao,
    isActive: classe.isActive,
    classeMaeId: classe.classeMaeId,
    departamentoIds: classe.departamentoIds,
  };
}

@ApiTags('classes')
@ApiBearerAuth()
@Controller('classes')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
export class ClassesController {
  constructor(
    private readonly classesService: ClassesService,
    private readonly temporalidadesService: TemporalidadesService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar as Classes do Plano de Classificação' })
  @ApiResponse({ status: 200, description: 'Classes listadas' })
  @ApiResponse({ status: 403, description: 'Departamento fora do escopo do usuário' })
  async findAll(
    @Query() query: QueryClasseDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ClasseResponseDto[]> {
    const classes = await this.classesService.findAll(
      { departamentoId: query.departamentoId },
      user,
    );
    return classes.map((c) => new ClasseResponseDto(c));
  }

  // Antes de ':id', que também casaria com este endereço.
  @Get('temporalidades-vigentes')
  @SomenteGed()
  @ApiOperation({ summary: 'Versão vigente da Temporalidade de cada Classe visível ao usuário' })
  @ApiResponse({ status: 200, description: 'Uma versão por Classe que tem Temporalidade' })
  async findVigentes(@CurrentUser() user: JwtPayload): Promise<TemporalidadeResponseDto[]> {
    const vigentes = await this.temporalidadesService.findVigentes(user);
    return vigentes.map((v) => new TemporalidadeResponseDto(v));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter Classe por ID' })
  @ApiResponse({ status: 200, description: 'Classe encontrada' })
  @ApiResponse({ status: 404, description: 'Classe não encontrada' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<ClasseResponseDto> {
    return new ClasseResponseDto(await this.classesService.findOne(id, user));
  }

  @Post()
  @Permissions(PERMISSAO_GERIR_PLANO)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Criar Classe no Plano de Classificação' })
  @ApiResponse({ status: 201, description: 'Classe criada' })
  @ApiResponse({ status: 400, description: 'Classe mãe ou departamento inválido' })
  @ApiResponse({ status: 409, description: 'Código já usado no plano' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateClasseDto,
  ): Promise<ClasseResponseDto> {
    const classe = await this.classesService.create(dto);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'CRIAR_CLASSE',
      entidade: 'Classe',
      entidadeId: classe.id,
      dadosAnteriores: null,
      dadosNovos: snapshot(classe),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new ClasseResponseDto(classe);
  }

  @Patch(':id')
  @Permissions(PERMISSAO_GERIR_PLANO)
  @ApiOperation({ summary: 'Atualizar Classe' })
  @ApiResponse({ status: 200, description: 'Classe atualizada' })
  @ApiResponse({ status: 400, description: 'Classe mãe inválida ou referência circular' })
  @ApiResponse({ status: 404, description: 'Classe não encontrada' })
  @ApiResponse({ status: 409, description: 'Código já usado no plano' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClasseDto,
  ): Promise<ClasseResponseDto> {
    const before = await this.classesService.findOne(id);
    const classe = await this.classesService.update(id, dto);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'ATUALIZAR_CLASSE',
      entidade: 'Classe',
      entidadeId: id,
      dadosAnteriores: snapshot(before),
      dadosNovos: snapshot(classe),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new ClasseResponseDto(classe);
  }

  @Delete(':id')
  @Permissions(PERMISSAO_GERIR_PLANO)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover Classe' })
  @ApiResponse({ status: 204, description: 'Classe removida' })
  @ApiResponse({ status: 404, description: 'Classe não encontrada' })
  @ApiResponse({ status: 409, description: 'Classe com filhas, Temporalidade ou itens vinculados' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    const before = await this.classesService.findOne(id);
    await this.classesService.remove(id);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'DELETAR_CLASSE',
      entidade: 'Classe',
      entidadeId: id,
      dadosAnteriores: snapshot(before),
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Get(':id/temporalidades')
  @SomenteGed()
  @ApiOperation({ summary: 'Histórico de versões da Temporalidade de uma Classe' })
  @ApiResponse({ status: 200, description: 'Versões, da mais nova para a mais antiga' })
  @ApiResponse({ status: 404, description: 'Classe não encontrada' })
  async findTemporalidades(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<TemporalidadeResponseDto[]> {
    const versoes = await this.temporalidadesService.findHistorico(id, user);
    return versoes.map((v) => new TemporalidadeResponseDto(v));
  }

  @Post(':id/temporalidades')
  @SomenteGed()
  @Permissions(PERMISSAO_GERIR_PLANO)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Publicar nova versão da Temporalidade de uma Classe folha' })
  @ApiResponse({ status: 201, description: 'Versão publicada' })
  @ApiResponse({ status: 400, description: 'Classe não é folha, ou Eliminação sem base legal' })
  @ApiResponse({ status: 404, description: 'Classe não encontrada' })
  async publishTemporalidade(
    @Req() req: HttpRequest,
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishTemporalidadeDto,
  ): Promise<TemporalidadeResponseDto> {
    const versao = await this.temporalidadesService.publish(id, dto, user.sub);
    void this.auditLogsService.log({
      usuarioId: user.sub,
      acao: 'PUBLICAR_TEMPORALIDADE',
      entidade: 'Temporalidade',
      entidadeId: versao.id,
      dadosAnteriores: null,
      dadosNovos: { ...versao, createdAt: versao.createdAt.toISOString() },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return new TemporalidadeResponseDto(versao);
  }
}
