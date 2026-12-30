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
import type { ArquivosIndicadoresDto, JwtPayload } from '@ged/types';
import type { Arquivo } from '@ged/database';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ExigeDepartamento } from '../acesso/exige-departamento';
import { ExigePermissao } from '../acesso/exige-permissao';
import { adicionaisNaAuditoria } from '../acesso/departamentos-adicionais';
import { auditarCascataNivelAcesso } from '../nivel-acesso/auditar-cascata';
import { ArquivosService, type ArquivoListFilter } from './arquivos.service';
import { CreateArquivoDto } from './dto/create-arquivo.dto';
import { UpdateArquivoDto } from './dto/update-arquivo.dto';
import { ArquivoResponseDto } from './dto/arquivo-response.dto';
import { QueryArquivoDto, QueryArquivosNoLocalDto, QueryDetalheArquivoDto, QueryIndicadoresArquivoDto } from './dto/query-arquivo.dto';
import { ReabrirDto } from '../../common/dto/reabrir.dto';
import type { DepartamentoParaCompartilhar, ResponsavelArquivo } from './interfaces/arquivo-repository.interface';

interface PaginatedArquivoResponse {
  readonly data: ArquivoResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('arquivos')
@ApiBearerAuth()
@Controller('arquivos')
@UseGuards(JwtAuthGuard)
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
    const [departamentosAdicionais, dossies, acoesDe] = await Promise.all([
      this.arquivosService.findAdicionais(arquivo.id),
      this.arquivosService.countDossiesByArquivo([arquivo.id], user, departamentoId),
      this.arquivosService.acoesPara(user),
    ]);
    return new ArquivoResponseDto({
      arquivo,
      departamentosAdicionais,
      dossies: dossies.get(arquivo.id),
      acoes: acoesDe(arquivo, departamentosAdicionais),
    });
  }

  @Get()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List all arquivos' })
  @ApiResponse({ status: 200, description: 'Arquivos listed successfully' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  async findAll(
    @Query() query: QueryArquivoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedArquivoResponse> {
    return this.paginaDe(query, user);
  }

  private async paginaDe(filtro: ArquivoListFilter, user: JwtPayload): Promise<PaginatedArquivoResponse> {
    const result = await this.arquivosService.findAll(filtro, user);
    const ids = result.data.map((arquivo) => arquivo.id);
    const [adicionaisByArquivo, dossiesByArquivo, acoesDe] = await Promise.all([
      this.arquivosService.findAdicionaisByArquivos(ids),
      this.arquivosService.countDossiesByArquivo(ids, user, filtro.departamentoId),
      this.arquivosService.acoesPara(user),
    ]);
    const data = result.data.map((arquivo) => {
      const departamentosAdicionais = adicionaisByArquivo.get(arquivo.id) ?? [];
      return new ArquivoResponseDto({
        arquivo,
        departamentosAdicionais,
        dossies: dossiesByArquivo.get(arquivo.id),
        acoes: acoesDe(arquivo, departamentosAdicionais),
      });
    });
    return { data, total: result.total, page: result.page, limit: result.limit };
  }

  // Antes de ':id' para não ser capturada como id.
  @Get('indicadores')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Totais gerais dos filtros da lista de Arquivos, sem página' })
  @ApiResponse({ status: 200, description: 'Total, abertos, encerrados e confidenciais' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  indicadores(
    @Query() query: QueryIndicadoresArquivoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ArquivosIndicadoresDto> {
    return this.arquivosService.indicadores(query, user);
  }

  @Get('responsaveis')
  @ApiOperation({ summary: 'Usuários ativos que podem ser responsáveis por um Arquivo' })
  @ApiResponse({
    status: 200,
    description: 'Opções de responsável, por nome (de quem não acessa todos os departamentos: só colegas)',
  })
  @ApiResponse({ status: 403, description: 'Não gerencia os Arquivos de nenhum departamento' })
  findResponsaveis(@CurrentUser() user: JwtPayload): Promise<ResponsavelArquivo[]> {
    return this.arquivosService.findResponsaveisDisponiveis(user);
  }

  @Get('departamentos')
  @ApiOperation({ summary: 'Departamentos ativos com que se pode compartilhar um Arquivo' })
  @ApiResponse({ status: 200, description: 'Os departamentos, por nome' })
  @ApiResponse({ status: 403, description: 'Não gerencia os Arquivos de nenhum departamento' })
  findDepartamentos(@CurrentUser() user: JwtPayload): Promise<DepartamentoParaCompartilhar[]> {
    return this.arquivosService.findDepartamentosParaCompartilhar(user);
  }

  // Configurações › Endereçamento: os locais são da instalação, e o que há neles, de qualquer departamento.
  @Get('no-local/:enderecamentoId')
  @ExigePermissao('GERENCIAR_ENDERECAMENTO_TIPOS')
  @ApiOperation({ summary: 'Arquivos que a pessoa vê num local do Endereçamento e nos sublocais' })
  @ApiResponse({ status: 200, description: 'Os Arquivos, de todos os departamentos que a pessoa alcança' })
  @ApiResponse({ status: 403, description: 'Without the permission to manage the Endereçamento' })
  @ApiResponse({ status: 404, description: 'Local not found' })
  findNoLocal(
    @Param('enderecamentoId', ParseUUIDPipe) enderecamentoId: string,
    @Query() { page, limit }: QueryArquivosNoLocalDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedArquivoResponse> {
    return this.paginaDe({ enderecamentoId, page, limit }, user);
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
  @ExigeDepartamento()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new arquivo' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento informado' })
  @ApiResponse({ status: 201, description: 'Arquivo created successfully' })
  @ApiResponse({ status: 400, description: 'Sem o departamento' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateArquivoDto,
  ): Promise<ArquivoResponseDto> {
    const arquivo = await this.arquivosService.create(dto, currentUser);
    const resposta = await this.toResponse(arquivo, currentUser);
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
        departamentosAdicionais: adicionaisNaAuditoria(resposta.departamentosAdicionais),
        enderecamentoId: arquivo.enderecamentoId,
        suporte: arquivo.suporte,
        responsavelId: arquivo.responsavelId,
        dataAbertura: arquivo.dataAbertura,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return resposta;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an arquivo' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Arquivo' })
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
    const adicionaisAntes = await this.arquivosService.findAdicionais(before.id);
    const { arquivo, alteracoesEmCascata } = await this.arquivosService.update(id, dto, currentUser);
    const adicionaisDepois = await this.arquivosService.findAdicionais(arquivo.id);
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
        departamentosAdicionais: adicionaisNaAuditoria(adicionaisAntes),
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
        departamentosAdicionais: adicionaisNaAuditoria(adicionaisDepois),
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
  @ApiOperation({ summary: 'Encerrar um arquivo' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Arquivo' })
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
  @ApiOperation({ summary: 'Reabrir um arquivo encerrado' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Arquivo' })
  @ApiResponse({ status: 200, description: 'Arquivo reaberto com sucesso' })
  @ApiResponse({
    status: 409,
    description: 'Arquivo já está aberto ou guarda itens que não deixam reabri-lo',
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
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an arquivo' })
  @ApiResponse({ status: 403, description: 'Sem a permissão no departamento do Arquivo' })
  @ApiResponse({ status: 204, description: 'Arquivo deleted successfully' })
  @ApiResponse({ status: 404, description: 'Arquivo not found' })
  @ApiResponse({ status: 409, description: 'Arquivo com Dossiês, ou com itens que a pessoa não pode excluir' })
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
      entidadeId: before.id,
      dadosAnteriores: { id: before.id, codigo: before.codigo, nome: before.nome },
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
