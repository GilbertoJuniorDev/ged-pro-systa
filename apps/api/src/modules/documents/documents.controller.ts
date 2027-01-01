import {
  BadRequestException,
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
  Next,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UploadComLimite } from '../../common/upload/upload-com-limite';
import type { AcaoNoDocumento, DocumentosIndicadoresDto, JwtPayload } from '@ged/types';
import { MODO_USO } from '@ged/database';
import type { Document } from '@ged/database';
import { ExigeDepartamento } from '../acesso/exige-departamento';
import { adicionaisNaAuditoria } from '../acesso/departamentos-adicionais';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DocumentsService, toIsoDate } from './documents.service';
import type { PaginatedDocuments } from './interfaces/document-repository.interface';
import { QueryConteudoDto } from '../../common/dto/query-conteudo.dto';
import type { LiberacoesDeAcesso, MudancaDeFase } from './documents.service';
import type { NomesDoDocumento } from './interfaces/document-repository.interface';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { DocumentResponseDto } from './dto/document-response.dto';
import { QueryDocumentDto, QueryIndicadoresDto } from './dto/query-document.dto';
import { entregarConteudo } from '../storage/entregar-conteudo';
import { ExigeModoUso, SomenteGed } from '../modo-uso/exige-modo-uso.decorator';
import { ExcluirDocumentDto } from './dto/excluir-document.dto';
import { TransferirDocumentDto } from './dto/transferir-document.dto';
import { QueryLixeiraDto } from './dto/query-lixeira.dto';
import { RecusarExclusaoDto } from './dto/recusar-exclusao.dto';
import { DocumentoNaLixeiraResponseDto } from './dto/documento-na-lixeira-response.dto';
import { purgaEm } from './lixeira/lixeira';
import { tipoDeConteudoAceito } from './tipo-do-conteudo';

const ConteudoInterceptor = UploadComLimite({
  campo: 'arquivo',
  variavel: 'STORAGE_MAX_FILE_SIZE',
  oQue: 'O Conteúdo',
  multer: {
    defParamCharset: 'utf8',
    fileFilter: (_req, file, callback) => {
      if (!tipoDeConteudoAceito(file.mimetype)) {
        callback(new BadRequestException('Tipo de arquivo não permitido'), false);
        return;
      }
      callback(null, true);
    },
  },
});

interface PaginatedLixeiraResponse {
  readonly data: DocumentoNaLixeiraResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

// Na listagem, cada item diz também o que a pessoa pode fazer nele, o nome do seu Dossiê, só para quem
// o abre (o mesmo alcance de GET /dossies/:id), e o nome de quem o protocolou, sem mais nada da pessoa;
// nulo se o usuário foi removido.
type DocumentoListadoResponse = DocumentResponseDto & {
  readonly acoes: readonly AcaoNoDocumento[];
  readonly dossie: { readonly id: string; readonly nome: string } | null;
  readonly protocoladoPor: string | null;
  /** O nome do departamento dono, se o Documento está na lista de outro por ter sido compartilhado com ele. */
  readonly compartilhadoPor: string | null;
};

// Um Documento, com o que a pessoa pode fazer nele: as telas não repetem a regra.
type DocumentoComAcoesResponse = DocumentResponseDto & {
  readonly departamentoInativo?: boolean;
  readonly acoes: readonly AcaoNoDocumento[];
};

// No detalhe, também os nomes do departamento e de quem protocolou. O departamento pode ser um a que o
// usuário não pertence (Público ou liberado) ou estar inativo.
type DocumentoDetalhadoResponse = DocumentoComAcoesResponse &
  NomesDoDocumento & { readonly protocoladoPorId: string | null };

// `jaRegistrado`: o mesmo envio já tinha criado este Documento (ver CreateDocumentDto.envioId).
type DocumentoProtocoladoResponse = DocumentoComAcoesResponse & { readonly jaRegistrado: boolean };

interface PaginatedDocumentResponse<T = DocumentResponseDto> {
  readonly data: T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List documents' })
  @ApiResponse({ status: 200, description: 'Documents listed successfully' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  async findAll(
    @Query() query: QueryDocumentDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDocumentResponse<DocumentoListadoResponse>> {
    return this.paginaListada(await this.documentsService.findAll(query, user), user, query.departamentoId);
  }

  // Sem exigir o departamento, e antes de `:id/...`: o que um Dossiê guarda abre mesmo com o dele inativo.
  @Get('do-dossie/:dossieId')
  @ApiOperation({ summary: 'Listar os Documentos de um Dossiê que a pessoa vê, seja qual for o departamento dele' })
  @ApiResponse({ status: 200, description: 'Documentos do Dossiê que a pessoa vê' })
  @ApiResponse({ status: 404, description: 'Dossiê não encontrado' })
  async doDossie(
    @Param('dossieId', ParseUUIDPipe) dossieId: string,
    @Query() query: QueryConteudoDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDocumentResponse<DocumentoListadoResponse>> {
    return this.paginaListada(await this.documentsService.findDoDossie(dossieId, query, user), user);
  }

  private async paginaListada(
    { data, total, page, limit }: PaginatedDocuments,
    user: JwtPayload,
    departamentoId?: string,
  ): Promise<PaginatedDocumentResponse<DocumentoListadoResponse>> {
    const exibirCicloDeVida = await this.documentsService.exibeCicloDeVida();
    const alcanceDe = await this.documentsService.alcanceDe(data, user);
    return {
      data: data.map((document) => {
        const { dossie, departamento } = document;
        const compartilhado = departamentoId !== undefined && document.departamentoId !== departamentoId;
        const { veODossie, acoes } = alcanceDe(document);
        return {
          ...this.documentsService.toResponseDto(document, undefined, exibirCicloDeVida),
          acoes,
          dossie: veODossie && dossie ? { id: dossie.id, nome: dossie.nome } : null,
          protocoladoPor: document.autor?.name ?? null,
          compartilhadoPor: compartilhado ? (departamento?.nome ?? null) : null,
        };
      }),
      total,
      page,
      limit,
    };
  }

  // Antes de `:id` para não ser capturada como id.
  @Get('indicadores')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Totais gerais dos filtros da lista de documentos, sem página' })
  @ApiResponse({ status: 200, description: 'Total, válidos, vencidos e confidenciais' })
  @ApiResponse({ status: 400, description: 'Without the departamento, invalid filter, or Fase in modo RED' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  indicadores(
    @Query() query: QueryIndicadoresDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<DocumentosIndicadoresDto> {
    return this.documentsService.indicadores(query, user);
  }

  // Antes de `:id` para não ser capturada como id.
  @Get('lixeira')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Listar documentos na Lixeira (restauráveis até a purga)' })
  @ApiResponse({ status: 200, description: 'Documentos na Lixeira que a pessoa vê; `acoes` diz se pode restaurar' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in, or without "Gerenciar Lixeira" in any' })
  async findAllNaLixeira(
    @Query() query: QueryLixeiraDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedLixeiraResponse> {
    const { data, total, page, limit } = await this.documentsService.findAllNaLixeira(query, user);
    const alcanceDe = await this.documentsService.alcanceDe(data, user);
    return {
      data: data.map((document) => toLixeiraResponse(document, alcanceDe(document).acoes)),
      total,
      page,
      limit,
    };
  }

  @Get('exclusoes-pendentes')
  @SomenteGed()
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Listar pedidos de exclusão pendentes; `acoes` diz quais a pessoa pode decidir' })
  @ApiResponse({ status: 200, description: 'Documentos com Exclusão pendente' })
  @ApiResponse({ status: 400, description: 'Without the departamento, or an invalid filter' })
  @ApiResponse({
    status: 403,
    description: 'Modo RED, the departamento is not one the user may work in, or without "Aprovar exclusão" in any',
  })
  async findAllComExclusaoPendente(
    @Query() query: QueryLixeiraDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDocumentResponse<DocumentoComAcoesResponse>> {
    const { data, total, page, limit } = await this.documentsService.findAllComExclusaoPendente(
      query,
      user,
    );
    const exibirCicloDeVida = await this.documentsService.exibeCicloDeVida();
    const alcanceDe = await this.documentsService.alcanceDe(data, user);
    return {
      data: data.map((document) => ({
        ...this.documentsService.toResponseDto(document, undefined, exibirCicloDeVida),
        acoes: alcanceDe(document).acoes,
      })),
      total,
      page,
      limit,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document by ID' })
  @ApiResponse({ status: 200, description: 'Document found' })
  @ApiResponse({ status: 400, description: 'The id is not a UUID' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<DocumentoDetalhadoResponse> {
    // Primeiro o acesso: sem ele, nada mais é lido.
    const document = await this.documentsService.findOne(id, user);
    const [resposta, nomes] = await Promise.all([
      this.respostaCompleta(document, user),
      this.documentsService.nomesDoDocumento(id),
    ]);
    return { ...resposta, ...nomes, protocoladoPorId: document.criadoPor };
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download the document file' })
  @ApiResponse({ status: 200, description: 'File stream' })
  @ApiResponse({ status: 403, description: 'The user can see the document but not download it' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 503, description: 'Storage unavailable' })
  async download(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
    @Next() next: NextFunction,
  ): Promise<StreamableFile> {
    const { document, stream } = await this.documentsService.getDownload(id, user);
    return entregarConteudo(res, next, document, stream);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ExigeDepartamento()
  @UseInterceptors(ConteudoInterceptor)
  @ApiOperation({ summary: 'Upload a new document' })
  @ApiResponse({ status: 201, description: 'Document created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid file, departamento, Classe or dossiê, or a Restrito or Sigiloso without Fundamento' })
  @ApiResponse({ status: 403, description: 'No access to the departamento, or no permission to protocolar or to set the level in it' })
  @ApiResponse({ status: 409, description: 'envioId already used by another document' })
  @ApiResponse({ status: 413, description: 'File above STORAGE_MAX_FILE_SIZE' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateDocumentDto,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<DocumentoProtocoladoResponse> {
    if (!file) throw new BadRequestException('Arquivo é obrigatório');
    const { document, jaRegistrado } = await this.documentsService.upload(
      { ...dto, actingUser: currentUser },
      file,
    );
    const resposta = { ...(await this.respostaCompleta(document, currentUser)), jaRegistrado };
    if (jaRegistrado) return resposta;
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: null,
      dadosNovos: {
        id: document.id,
        nome: document.nome,
        departamentoId: document.departamentoId,
        classeId: document.classeId,
        temporalidadeId: document.temporalidadeId,
        dossieId: document.dossieId,
        nivelAcesso: document.nivelAcesso,
        fundamento: document.fundamento,
        fundamentoTexto: document.fundamentoTexto,
        ...liberacoesNaAuditoria(resposta),
        arquivoNome: document.arquivoNome,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return resposta;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update document metadata' })
  @ApiResponse({ status: 200, description: 'Document updated successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 400, description: 'Invalid Classe, dossiê or departamento, or closing the level without Fundamento' })
  @ApiResponse({ status: 403, description: 'The user can see the document but not change this in it' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateDocumentDto,
  ): Promise<DocumentoComAcoesResponse> {
    const before = await this.documentsService.findOne(id, currentUser);
    const grantsBefore = await this.documentsService.getAccessGrants(before.id);
    const document = await this.documentsService.update(id, dto, currentUser);
    const grantsAfter = await this.documentsService.getAccessGrants(document.id);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: {
        nome: before.nome,
        descricao: before.descricao,
        nivelAcesso: before.nivelAcesso,
        fundamento: before.fundamento,
        fundamentoTexto: before.fundamentoTexto,
        departamentoId: before.departamentoId,
        classeId: before.classeId,
        temporalidadeId: before.temporalidadeId,
        dossieId: before.dossieId,
        isActive: before.isActive,
        ...liberacoesNaAuditoria(grantsBefore),
      },
      dadosNovos: {
        nome: document.nome,
        descricao: document.descricao,
        nivelAcesso: document.nivelAcesso,
        fundamento: document.fundamento,
        fundamentoTexto: document.fundamentoTexto,
        departamentoId: document.departamentoId,
        classeId: document.classeId,
        temporalidadeId: document.temporalidadeId,
        dossieId: document.dossieId,
        isActive: document.isActive,
        ...liberacoesNaAuditoria(grantsAfter),
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, currentUser);
  }

  @Patch(':id/transferir')
  @SomenteGed()
  @ApiOperation({ summary: 'Transferir: Fase Corrente → Intermediária' })
  @ApiResponse({ status: 200, description: 'Document transferred successfully' })
  @ApiResponse({ status: 400, description: 'Before the deadline of the Fase Corrente without a justificativa' })
  @ApiResponse({ status: 403, description: 'Modo RED, or without the permission in the departamento of the document' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Document is not in Fase Corrente or has no Classe or Temporalidade' })
  async transferir(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() { justificativa }: TransferirDocumentDto,
  ): Promise<DocumentoComAcoesResponse> {
    const mudanca = await this.documentsService.transferir(id, currentUser, justificativa);
    this.auditarMudancaDeFase('TRANSFERIR_DOCUMENTO', mudanca, req, currentUser, justificativa);
    return this.respostaCompleta(mudanca.document, currentUser);
  }

  @Patch(':id/recolher')
  @SomenteGed()
  @ApiOperation({ summary: 'Recolher: Fase Intermediária → Permanente (Guarda permanente)' })
  @ApiResponse({ status: 200, description: 'Document recolhido successfully' })
  @ApiResponse({ status: 403, description: 'Modo RED, or without the permission in the departamento of the document' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({
    status: 409,
    description: 'Document is in a Dossiê, is not in Fase Intermediária or was not avaliado for guarda permanente',
  })
  async recolher(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentoComAcoesResponse> {
    const mudanca = await this.documentsService.recolher(id, currentUser);
    this.auditarMudancaDeFase('RECOLHER_DOCUMENTO', mudanca, req, currentUser);
    return this.respostaCompleta(mudanca.document, currentUser);
  }

  @Patch(':id/adotar-temporalidade-vigente')
  @SomenteGed()
  @ApiOperation({ summary: 'Adotar a versão vigente da Temporalidade da Classe do documento' })
  @ApiResponse({ status: 200, description: 'Versão vigente adotada' })
  @ApiResponse({ status: 403, description: 'Modo RED, or without the permission in the departamento of the document' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({
    status: 409,
    description: 'Document has no Classe, is Permanente or already has the versão vigente',
  })
  async adotarTemporalidadeVigente(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentoComAcoesResponse> {
    const { document, anterior } = await this.documentsService.adotarTemporalidadeVigente(
      id,
      currentUser,
    );
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ADOTAR_TEMPORALIDADE_VIGENTE',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: { ...anterior },
      dadosNovos: {
        temporalidadeId: document.temporalidadeId,
        temporalidadeVersao: document.temporalidade?.versao ?? null,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, currentUser);
  }

  // Resposta de um Documento único: com as liberações de acesso, o que a pessoa pode fazer nele e o
  // ciclo de vida conforme o Modo de uso.
  private async respostaCompleta(document: Document, user: JwtPayload): Promise<DocumentoComAcoesResponse> {
    const [alcanceDe, exibirCicloDeVida] = await Promise.all([
      this.documentsService.alcanceDe([document], user),
      this.documentsService.exibeCicloDeVida(),
    ]);
    const { acoes, liberacoes, departamentoInativo } = alcanceDe(document);
    return {
      departamentoInativo,
      ...this.documentsService.toResponseDto(document, liberacoes, exibirCicloDeVida),
      acoes,
    };
  }

  // O histórico de Fases do Documento é a trilha destes registros de auditoria.
  private auditarMudancaDeFase(
    acao: 'TRANSFERIR_DOCUMENTO' | 'RECOLHER_DOCUMENTO',
    { document, anterior }: MudancaDeFase,
    req: HttpRequest,
    currentUser: JwtPayload,
    justificativa?: string,
  ): void {
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao,
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: { ...anterior },
      dadosNovos: {
        fase: document.fase,
        faseDesde: toIsoDate(document.faseDesde),
        ...(justificativa && { justificativa }),
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  // Exclusão direta: só no RED. No GED a exclusão passa pelo pedido aprovado (#44).
  @Delete(':id')
  @ExigeModoUso(MODO_USO.RED)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Excluir: envia o documento para a Lixeira (exige motivo)' })
  @ApiResponse({ status: 204, description: 'Documento enviado para a Lixeira' })
  @ApiResponse({ status: 400, description: 'Motivo não informado' })
  @ApiResponse({ status: 403, description: 'Modo GED, or without "Excluir" in the departamento of the document' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ExcluirDocumentDto,
  ): Promise<void> {
    const document = await this.documentsService.excluir(id, dto.motivo, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'EXCLUIR_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: {
        nome: document.nome,
        numeroProtocolo: document.numeroProtocolo,
        arquivoNome: document.arquivoNome,
        departamentoId: document.departamentoId,
      },
      dadosNovos: {
        excluidoEm: document.excluidoEm,
        motivoExclusao: document.motivoExclusao,
        excluidoPor: document.excluidoPor,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  // Exclusão no GED: pedido com motivo, decidido por outro usuário (aprovar/recusar).
  @Post(':id/pedido-exclusao')
  @SomenteGed()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Pedir a exclusão de documento protocolado por erro (GED)' })
  @ApiResponse({ status: 201, description: 'Pedido registrado: documento com Exclusão pendente' })
  @ApiResponse({ status: 400, description: 'Motivo não informado' })
  @ApiResponse({ status: 403, description: 'Modo RED, or without the permission in the departamento of the document' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Pedido de exclusão já pendente' })
  async solicitarExclusao(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ExcluirDocumentDto,
  ): Promise<DocumentoComAcoesResponse> {
    const document = await this.documentsService.solicitarExclusao(id, dto.motivo, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'SOLICITAR_EXCLUSAO_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: null,
      dadosNovos: {
        exclusaoSolicitadaEm: document.exclusaoSolicitadaEm,
        exclusaoSolicitadaPor: document.exclusaoSolicitadaPor,
        motivoExclusaoSolicitada: document.motivoExclusaoSolicitada,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, currentUser);
  }

  @Post(':id/pedido-exclusao/aprovar')
  @SomenteGed()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Aprovar o pedido de exclusão: o documento vai para a Lixeira' })
  @ApiResponse({ status: 204, description: 'Documento enviado para a Lixeira' })
  @ApiResponse({ status: 403, description: 'Modo RED, or aprovador is the solicitante' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Sem pedido de exclusão pendente' })
  async aprovarExclusao(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<void> {
    const { document, anterior } = await this.documentsService.aprovarExclusao(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'APROVAR_EXCLUSAO_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: pedidoDeExclusaoAuditado(anterior),
      dadosNovos: {
        excluidoEm: document.excluidoEm,
        motivoExclusao: document.motivoExclusao,
        excluidoPor: document.excluidoPor,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Post(':id/pedido-exclusao/recusar')
  @SomenteGed()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recusar o pedido de exclusão (exige motivo)' })
  @ApiResponse({ status: 200, description: 'Pedido encerrado; documento mantido' })
  @ApiResponse({ status: 400, description: 'Motivo não informado' })
  @ApiResponse({ status: 403, description: 'Modo RED, or the user is the solicitante' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Sem pedido de exclusão pendente' })
  async recusarExclusao(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: RecusarExclusaoDto,
  ): Promise<DocumentoComAcoesResponse> {
    const { document, anterior } = await this.documentsService.recusarExclusao(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'RECUSAR_EXCLUSAO_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      dadosAnteriores: pedidoDeExclusaoAuditado(anterior),
      dadosNovos: { motivoRecusa: dto.motivo },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, currentUser);
  }

  @Post(':id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restaurar documento da Lixeira, ou cancelar seu pedido de exclusão pendente',
  })
  @ApiResponse({ status: 200, description: 'Documento restaurado ou pedido cancelado' })
  @ApiResponse({ status: 403, description: 'Without "Gerenciar Lixeira", or the pedido is of someone else' })
  @ApiResponse({ status: 404, description: 'Document not in the Lixeira' })
  async restaurar(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentoComAcoesResponse> {
    const { tipo, document, anterior } = await this.documentsService.restaurar(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      entidade: 'Document',
      entidadeId: document.id,
      nivelAcesso: document.nivelAcesso,
      ...(tipo === 'PEDIDO_CANCELADO'
        ? {
            acao: 'CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO',
            dadosAnteriores: pedidoDeExclusaoAuditado(anterior),
            dadosNovos: { exclusaoSolicitadaEm: null },
          }
        : {
            acao: 'RESTAURAR_DOCUMENTO',
            dadosAnteriores: {
              excluidoEm: anterior.excluidoEm,
              motivoExclusao: anterior.motivoExclusao,
              excluidoPor: anterior.excluidoPor,
            },
            dadosNovos: { excluidoEm: null },
          }),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, currentUser);
  }
}

function liberacoesNaAuditoria({
  departamentosAdicionais,
  acessoUsuarioIds,
}: LiberacoesDeAcesso): Record<string, readonly string[]> {
  return { departamentosAdicionais: adicionaisNaAuditoria(departamentosAdicionais), acessoUsuarioIds };
}

function pedidoDeExclusaoAuditado(document: Document): Record<string, unknown> {
  return {
    nome: document.nome,
    numeroProtocolo: document.numeroProtocolo,
    exclusaoSolicitadaEm: document.exclusaoSolicitadaEm,
    exclusaoSolicitadaPor: document.exclusaoSolicitadaPor,
    motivoExclusaoSolicitada: document.motivoExclusaoSolicitada,
  };
}

function toLixeiraResponse(document: Document, acoes: readonly AcaoNoDocumento[]): DocumentoNaLixeiraResponseDto {
  const { excluidoEm, motivoExclusao } = document;
  if (excluidoEm === null || motivoExclusao === null) {
    throw new Error(`Documento ${document.id} listado na Lixeira sem excluido_em/motivo`);
  }
  return new DocumentoNaLixeiraResponseDto({
    id: document.id,
    nome: document.nome,
    numeroProtocolo: document.numeroProtocolo,
    arquivoNome: document.arquivoNome,
    departamentoId: document.departamentoId,
    nivelAcesso: document.nivelAcesso,
    excluidoEm,
    motivoExclusao,
    excluidoPor: document.excluidoPor,
    purgaEm: purgaEm(excluidoEm),
    acoes,
  });
}
