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
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { DossiesIndicadoresDto, JwtPayload } from '@ged/types';
import { DOSSIE_STATUS, MODO_USO } from '@ged/database';
import type { Dossie } from '@ged/database';
import { ExigeDepartamento } from '../acesso/exige-departamento';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { auditarCascataNivelAcesso } from '../nivel-acesso/auditar-cascata';
import { DossiesService } from './dossies.service';
import type { PaginatedDossies } from './interfaces/dossie-repository.interface';
import { QueryConteudoDto } from '../../common/dto/query-conteudo.dto';
import { CreateDossieDto } from './dto/create-dossie.dto';
import { UpdateDossieDto } from './dto/update-dossie.dto';
import { DossieResponseDto } from './dto/dossie-response.dto';
import { ReabrirDto } from '../../common/dto/reabrir.dto';
import { QueryDossieDto, QueryIndicadoresDossieDto } from './dto/query-dossie.dto';

interface PaginatedDossieResponse {
  readonly data: DossieResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('dossies')
@ApiBearerAuth()
@Controller('dossies')
@UseGuards(JwtAuthGuard)
export class DossiesController {
  constructor(
    private readonly dossiesService: DossiesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly modoUsoService: ModoUsoService,
  ) {}

  // No RED, respostas de Dossiê omitem a Temporalidade (spec #30, "Modo de uso").
  private exibeCicloDeVida(): Promise<boolean> {
    return this.modoUsoService.permite([MODO_USO.GED]);
  }

  private async toResponse(dossie: Dossie, user: JwtPayload): Promise<DossieResponseDto> {
    const [counts, acoesDe, departamentoInativo, exibirCicloDeVida] = await Promise.all([
      this.dossiesService.countDocumentsByDossie([dossie.id], user),
      this.dossiesService.acoesPara(user),
      this.dossiesService.estaEmInativo(dossie, user),
      this.exibeCicloDeVida(),
    ]);
    return new DossieResponseDto(
      { ...dossie, documentsCount: counts.get(dossie.id) ?? 0, acoes: acoesDe(dossie), departamentoInativo },
      exibirCicloDeVida,
    );
  }

  @Get()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List all dossiês' })
  @ApiResponse({ status: 200, description: 'Dossiês listed successfully' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  async findAll(
    @Query() query: QueryDossieDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDossieResponse> {
    return this.paginaDe(await this.dossiesService.findAll(query, user), user);
  }

  // Antes de ':id'. Sem exigir o departamento: o que um Arquivo guarda abre mesmo com o dele inativo.
  @Get('do-arquivo/:arquivoId')
  @ApiOperation({ summary: 'Listar os Dossiês de um Arquivo que a pessoa vê, seja qual for o departamento dele' })
  @ApiResponse({ status: 200, description: 'Dossiês do Arquivo que a pessoa vê' })
  @ApiResponse({ status: 404, description: 'Arquivo não encontrado' })
  async doArquivo(
    @Param('arquivoId', ParseUUIDPipe) arquivoId: string,
    @Query() query: QueryConteudoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDossieResponse> {
    return this.paginaDe(await this.dossiesService.findDoArquivo(arquivoId, query, user), user);
  }

  private async paginaDe(result: PaginatedDossies, user: JwtPayload): Promise<PaginatedDossieResponse> {
    const [counts, acoesDe, exibirCicloDeVida] = await Promise.all([
      this.dossiesService.countDocumentsByDossie(
        result.data.map((d) => d.id),
        user,
      ),
      this.dossiesService.acoesPara(user),
      this.exibeCicloDeVida(),
    ]);
    const data = result.data.map(
      (dossie) =>
        new DossieResponseDto(
          { ...dossie, documentsCount: counts.get(dossie.id) ?? 0, acoes: acoesDe(dossie) },
          exibirCicloDeVida,
        ),
    );
    return { data, total: result.total, page: result.page, limit: result.limit };
  }

  // Antes de ':id' para não ser capturada como id.
  @Get('indicadores')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Totais gerais dos filtros da lista de Dossiês, sem página' })
  @ApiResponse({ status: 200, description: 'Total, abertos, encerrados e uso de Classe' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  indicadores(
    @Query() query: QueryIndicadoresDossieDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<DossiesIndicadoresDto> {
    return this.dossiesService.indicadores(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get dossiê by ID' })
  @ApiResponse({ status: 200, description: 'Dossiê found' })
  @ApiResponse({ status: 404, description: 'Dossiê not found' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<DossieResponseDto> {
    const dossie = await this.dossiesService.findOne(id, user);
    return this.toResponse(dossie, user);
  }

  @Post()
  @ExigeDepartamento()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new dossiê' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento informado' })
  @ApiResponse({ status: 201, description: 'Dossiê created successfully' })
  @ApiResponse({ status: 400, description: 'Sem o departamento' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateDossieDto,
  ): Promise<DossieResponseDto> {
    const dossie = await this.dossiesService.create(dto, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_DOSSIE',
      entidade: 'Dossie',
      entidadeId: dossie.id,
      dadosAnteriores: null,
      dadosNovos: {
        id: dossie.id,
        nome: dossie.nome,
        descricao: dossie.descricao,
        status: dossie.status,
        departamentoId: dossie.departamentoId,
        classeId: dossie.classeId,
        nivelAcesso: dossie.nivelAcesso,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.toResponse(dossie, currentUser);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a dossiê' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Dossiê' })
  @ApiResponse({ status: 200, description: 'Dossiê updated successfully' })
  @ApiResponse({ status: 404, description: 'Dossiê not found' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateDossieDto,
  ): Promise<DossieResponseDto> {
    const before = await this.dossiesService.findOne(id, currentUser);
    const { dossie, alteracoesEmCascata } = await this.dossiesService.update(id, dto, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_DOSSIE',
      entidade: 'Dossie',
      entidadeId: dossie.id,
      dadosAnteriores: {
        id: before.id,
        nome: before.nome,
        descricao: before.descricao,
        status: before.status,
        departamentoId: before.departamentoId,
        classeId: before.classeId,
        nivelAcesso: before.nivelAcesso,
      },
      dadosNovos: {
        id: dossie.id,
        nome: dossie.nome,
        descricao: dossie.descricao,
        status: dossie.status,
        departamentoId: dossie.departamentoId,
        classeId: dossie.classeId,
        nivelAcesso: dossie.nivelAcesso,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    auditarCascataNivelAcesso(
      this.auditLogsService,
      alteracoesEmCascata,
      { entidade: 'Dossie', entidadeId: dossie.id },
      {
        usuarioId: currentUser.sub,
        ipCliente: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
      },
    );
    return this.toResponse(dossie, currentUser);
  }

  @Patch(':id/encerrar')
  @ApiOperation({ summary: 'Encerrar um dossiê' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Dossiê' })
  @ApiResponse({ status: 200, description: 'Dossiê encerrado com sucesso' })
  @ApiResponse({ status: 404, description: 'Dossiê não encontrado' })
  @ApiResponse({ status: 409, description: 'Dossiê já encerrado ou em Arquivo encerrado' })
  async encerrar(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DossieResponseDto> {
    const dossie = await this.dossiesService.encerrar(id, currentUser);
    const response = await this.toResponse(dossie, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ENCERRAR_DOSSIE',
      entidade: 'Dossie',
      entidadeId: dossie.id,
      dadosAnteriores: { status: DOSSIE_STATUS.ABERTO, dataEncerramento: null },
      dadosNovos: {
        status: response.status,
        dataEncerramento: response.dataEncerramento,
        temporalidadeId: dossie.temporalidadeId,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return response;
  }

  @Patch(':id/reabrir')
  @ApiOperation({ summary: 'Reabrir um dossiê encerrado (exige motivo)' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Dossiê' })
  @ApiResponse({ status: 200, description: 'Dossiê reaberto com sucesso' })
  @ApiResponse({ status: 404, description: 'Dossiê não encontrado' })
  @ApiResponse({
    status: 409,
    description: 'Dossiê já aberto, em Arquivo encerrado ou com itens que não deixam reabri-lo',
  })
  async reabrir(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ReabrirDto,
  ): Promise<DossieResponseDto> {
    const before = await this.dossiesService.findOne(id, currentUser);
    const anterior = new DossieResponseDto({ ...before, documentsCount: 0, acoes: [] });
    const dossie = await this.dossiesService.reabrir(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'REABRIR_DOSSIE',
      entidade: 'Dossie',
      entidadeId: dossie.id,
      dadosAnteriores: { status: anterior.status, dataEncerramento: anterior.dataEncerramento },
      dadosNovos: { status: dossie.status, motivo: dto.motivo },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.toResponse(dossie, currentUser);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a dossiê' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Dossiê' })
  @ApiResponse({ status: 204, description: 'Dossiê deleted successfully' })
  @ApiResponse({ status: 409, description: 'Dossiê guarda itens que a pessoa não pode excluir' })
  @ApiResponse({ status: 404, description: 'Dossiê not found' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<void> {
    const before = await this.dossiesService.findOne(id, currentUser);
    await this.dossiesService.remove(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'DELETAR_DOSSIE',
      entidade: 'Dossie',
      entidadeId: before.id,
      dadosAnteriores: {
        id: before.id,
        nome: before.nome,
        descricao: before.descricao,
        status: before.status,
        departamentoId: before.departamentoId,
        classeId: before.classeId,
        nivelAcesso: before.nivelAcesso,
      },
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
