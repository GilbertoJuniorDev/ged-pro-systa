import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { ArquivosIndicadoresDto, JwtPayload } from '@ged/types';
import type { Arquivo } from '@ged/database';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { auditarCascataNivelAcesso } from '../nivel-acesso/auditar-cascata';
import { ArquivosService } from './arquivos.service';
import { CreateArquivoDto } from './dto/create-arquivo.dto';
import { UpdateArquivoDto } from './dto/update-arquivo.dto';
import { ArquivoResponseDto } from './dto/arquivo-response.dto';
import { QueryArquivoDto, QueryDetalheArquivoDto, QueryIndicadoresArquivoDto } from './dto/query-arquivo.dto';
import { ReabrirDto } from '../../common/dto/reabrir.dto';
import type { ResponsavelArquivo } from './interfaces/arquivo-repository.interface';

interface PaginatedArquivoResponse {
  readonly data: ArquivoResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('arquivos')
@ApiBearerAuth()
@Controller('arquivos')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
export class ArquivosController {
  constructor(
    private readonly arquivosService: ArquivosService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private async toResponse(
    arquivo: Arquivo,
    user: JwtPayload,
    departamentoId?: string,
  ): Promise<ArquivoResponseDto> {
    const [departamentoIds, dossies] = await Promise.all([
      this.arquivosService.findDepartamentoIds(arquivo.id),
      this.arquivosService.countDossiesByArquivo([arquivo.id], user, departamentoId),
    ]);
    return new ArquivoResponseDto({ arquivo, departamentoIds, dossies: dossies.get(arquivo.id) });
  }

  @Get()
  @ApiOperation({ summary: 'List all arquivos' })
  @ApiResponse({ status: 200, description: 'Arquivos listed successfully' })
  async findAll(
    @Query() query: QueryArquivoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedArquivoResponse> {
    const result = await this.arquivosService.findAll(query, user);
    const ids = result.data.map((arquivo) => arquivo.id);
    const [departamentoIdsByArquivo, dossiesByArquivo] = await Promise.all([
      this.arquivosService.findDepartamentoIdsByArquivos(ids),
      this.arquivosService.countDossiesByArquivo(ids, user, query.departamentoId),
    ]);
    const data = result.data.map(
      (arquivo) =>
        new ArquivoResponseDto({
          arquivo,
          departamentoIds: departamentoIdsByArquivo.get(arquivo.id) ?? [],
          dossies: dossiesByArquivo.get(arquivo.id),
        }),
    );
    return { data, total: result.total, page: result.page, limit: result.limit };
  }

  // Antes de ':id' para não ser capturada como id.
  @Get('indicadores')
  @ApiOperation({ summary: 'Totais gerais dos filtros da lista de Arquivos, sem página' })
  @ApiResponse({ status: 200, description: 'Total, abertos, encerrados e confidenciais' })
  indicadores(
    @Query() query: QueryIndicadoresArquivoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ArquivosIndicadoresDto> {
    return this.arquivosService.indicadores(query, user);
  }

  @Get('responsaveis')
  @Permissions('ARQUIVOS_MANAGE')
  @ApiOperation({ summary: 'Usuários ativos que podem ser responsáveis por um Arquivo' })
  @ApiResponse({
    status: 200,
    description: 'Opções de responsável, por nome (fora de ADMIN: só colegas de departamento)',
  })
  findResponsaveis(@CurrentUser() user: JwtPayload): Promise<ResponsavelArquivo[]> {
    return this.arquivosService.findResponsaveisDisponiveis(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get arquivo by ID' })
  @ApiResponse({ status: 200, description: 'Arquivo found' })
  @ApiResponse({ status: 404, description: 'Arquivo not found' })
  async findOne(
    @Param('id') id: string,
    @Query() { departamentoId }: QueryDetalheArquivoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ArquivoResponseDto> {
    const arquivo = await this.arquivosService.findOne(id, user);
    return this.toResponse(arquivo, user, departamentoId);
  }

  @Post()
  @Permissions('ARQUIVOS_MANAGE')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new arquivo' })
  @ApiResponse({ status: 201, description: 'Arquivo created successfully' })
  @ApiResponse({ status: 400, description: 'Departamento não encontrado' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateArquivoDto,
  ): Promise<ArquivoResponseDto> {
    const arquivo = await this.arquivosService.create(dto, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_ARQUIVO',
      entidade: 'Arquivo',
      entidadeId: arquivo.id,
      dadosAnteriores: null,
      dadosNovos: {
        id: arquivo.id,
        codigo: arquivo.codigo,
        nome: arquivo.nome,
        departamentoId: arquivo.departamentoId,
        nivelAcesso: arquivo.nivelAcesso,
        enderecamentoId: arquivo.enderecamentoId,
        suporte: arquivo.suporte,
        responsavelId: arquivo.responsavelId,
        dataAbertura: arquivo.dataAbertura,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.toResponse(arquivo, currentUser);
  }

  @Patch(':id')
  @Permissions('ARQUIVOS_MANAGE')
  @ApiOperation({ summary: 'Update an arquivo' })
  @ApiResponse({ status: 200, description: 'Arquivo updated successfully' })
  @ApiResponse({ status: 404, description: 'Arquivo not found' })
  @ApiResponse({ status: 409, description: 'Arquivo encerrado' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateArquivoDto,
  ): Promise<ArquivoResponseDto> {
    const before = await this.arquivosService.findOne(id, currentUser);
    const { arquivo, alteracoesEmCascata } = await this.arquivosService.update(id, dto, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_ARQUIVO',
      entidade: 'Arquivo',
      entidadeId: arquivo.id,
      dadosAnteriores: {
        id: before.id,
        nome: before.nome,
        descricao: before.descricao,
        nivelAcesso: before.nivelAcesso,
        enderecamentoId: before.enderecamentoId,
        suporte: before.suporte,
        responsavelId: before.responsavelId,
        dataAbertura: before.dataAbertura,
      },
      dadosNovos: {
        id: arquivo.id,
        nome: arquivo.nome,
        descricao: arquivo.descricao,
        nivelAcesso: arquivo.nivelAcesso,
        enderecamentoId: arquivo.enderecamentoId,
        suporte: arquivo.suporte,
        responsavelId: arquivo.responsavelId,
        dataAbertura: arquivo.dataAbertura,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    auditarCascataNivelAcesso(
      this.auditLogsService,
      alteracoesEmCascata,
      { entidade: 'Arquivo', entidadeId: arquivo.id },
      {
        usuarioId: currentUser.sub,
        ipCliente: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
      },
    );
    return this.toResponse(arquivo, currentUser);
  }

  @Patch(':id/encerrar')
  @Permissions('ARQUIVOS_MANAGE')
  @ApiOperation({ summary: 'Encerrar um arquivo' })
  @ApiResponse({ status: 200, description: 'Arquivo encerrado com sucesso' })
  @ApiResponse({ status: 409, description: 'Arquivo já está encerrado' })
  async encerrar(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<ArquivoResponseDto> {
    const before = await this.arquivosService.findOne(id, currentUser);
    const arquivo = await this.arquivosService.encerrar(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ENCERRAR_ARQUIVO',
      entidade: 'Arquivo',
      entidadeId: arquivo.id,
      dadosAnteriores: { status: before.status },
      dadosNovos: { status: arquivo.status, dataEncerramento: arquivo.dataEncerramento },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.toResponse(arquivo, currentUser);
  }

  @Patch(':id/reabrir')
  @Permissions('ARQUIVOS_MANAGE')
  @ApiOperation({ summary: 'Reabrir um arquivo encerrado' })
  @ApiResponse({ status: 200, description: 'Arquivo reaberto com sucesso' })
  @ApiResponse({
    status: 409,
    description: 'Arquivo já está aberto ou tem documento fora da Fase Corrente',
  })
  async reabrir(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ReabrirDto,
  ): Promise<ArquivoResponseDto> {
    const before = await this.arquivosService.findOne(id, currentUser);
    const arquivo = await this.arquivosService.reabrir(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'REABRIR_ARQUIVO',
      entidade: 'Arquivo',
      entidadeId: arquivo.id,
      dadosAnteriores: { status: before.status, dataEncerramento: before.dataEncerramento },
      dadosNovos: { status: arquivo.status, motivo: dto.motivo },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.toResponse(arquivo, currentUser);
  }

  @Delete(':id')
  @Permissions('ARQUIVOS_MANAGE')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an arquivo' })
  @ApiResponse({ status: 204, description: 'Arquivo deleted successfully' })
  @ApiResponse({ status: 404, description: 'Arquivo not found' })
  @ApiResponse({ status: 409, description: 'Arquivo com Dossiês' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<void> {
    const before = await this.arquivosService.findOne(id, currentUser);
    await this.arquivosService.remove(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'REMOVER_ARQUIVO',
      entidade: 'Arquivo',
      entidadeId: id,
      dadosAnteriores: { id: before.id, codigo: before.codigo, nome: before.nome },
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
