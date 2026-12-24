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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { StreamableFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { DocumentosIndicadoresDto, JwtPayload } from '@ged/types';
import { MODO_USO } from '@ged/database';
import type { Document } from '@ged/database';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DocumentsService, toIsoDate } from './documents.service';
import type { LiberacoesDeAcesso } from './documents.service';
import type { MudancaDeFase } from './documents.service';
import type { NomesDoDocumento } from './interfaces/document-repository.interface';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { DocumentResponseDto } from './dto/document-response.dto';
import { QueryDocumentDto, QueryIndicadoresDto } from './dto/query-document.dto';
import { entregarConteudo } from '../storage/entregar-conteudo';
import { ExigeModoUso, SomenteGed } from '../modo-uso/exige-modo-uso.decorator';
import { ExcluirDocumentDto } from './dto/excluir-document.dto';
import { QueryLixeiraDto } from './dto/query-lixeira.dto';
import { RecusarExclusaoDto } from './dto/recusar-exclusao.dto';
import { DocumentoNaLixeiraResponseDto } from './dto/documento-na-lixeira-response.dto';
import { purgaEm } from './lixeira/lixeira';

// Multer decorators evaluate at class-definition time (before Nest DI is up), so this
// reads STORAGE_MAX_FILE_SIZE directly from process.env rather than via ConfigService.
const MAX_FILE_SIZE = Number(process.env['STORAGE_MAX_FILE_SIZE']) || 26_214_400;
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'text/plain',
];

// O Multer 2 aceita a opção, mas os tipos do Nest ainda não a declaram.
interface OpcoesDeUpload extends MulterOptions {
  /** Codificação do nome do Conteúdo no envio. O navegador usa UTF-8; o padrão do Multer é latin1. */
  readonly defParamCharset: 'utf8';
}

const OPCOES_DO_CONTEUDO: OpcoesDeUpload = {
  storage: memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  defParamCharset: 'utf8',
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      callback(new BadRequestException('Tipo de arquivo não permitido'), false);
      return;
    }
    callback(null, true);
  },
};

interface PaginatedLixeiraResponse {
  readonly data: DocumentoNaLixeiraResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

// Na listagem, cada item diz também se o usuário pode alterá-lo, que é o que libera as ações, o
// nome do seu Dossiê, só para quem pode alterá-lo (o mesmo alcance de GET /dossies/:id), e o nome
// de quem o protocolou, sem mais nada da pessoa; nulo se o usuário foi removido.
type DocumentoListadoResponse = DocumentResponseDto & {
  readonly podeAlterar: boolean;
  readonly dossie: { readonly id: string; readonly nome: string } | null;
  readonly protocoladoPor: string | null;
};

// No detalhe: se o usuário pode alterar o Documento e os nomes do departamento e de quem protocolou.
// O departamento pode ser um a que o usuário não pertence (Público ou liberado) ou estar inativo.
type DocumentoDetalhadoResponse = DocumentResponseDto &
  NomesDoDocumento & { readonly podeAlterar: boolean };

// `jaRegistrado`: o mesmo envio já tinha criado este Documento (ver CreateDocumentDto.envioId).
type DocumentoProtocoladoResponse = DocumentResponseDto & { readonly jaRegistrado: boolean };

interface PaginatedDocumentResponse<T = DocumentResponseDto> {
  readonly data: T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List documents' })
  @ApiResponse({ status: 200, description: 'Documents listed successfully' })
  async findAll(
    @Query() query: QueryDocumentDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDocumentResponse<DocumentoListadoResponse>> {
    const { data, total, page, limit } = await this.documentsService.findAll(query, user);
    const exibirCicloDeVida = await this.documentsService.exibeCicloDeVida();
    const podeAlterar = await this.documentsService.alteravelPor(user);
    return {
      data: data.map((document) => {
        const { dossie } = document;
        const alteravel = podeAlterar(document);
        return {
          ...this.documentsService.toResponseDto(document, undefined, exibirCicloDeVida),
          podeAlterar: alteravel,
          dossie: alteravel && dossie ? { id: dossie.id, nome: dossie.nome } : null,
          protocoladoPor: document.autor?.name ?? null,
        };
      }),
      total,
      page,
      limit,
    };
  }

  // Antes de `:id` para não ser capturada como id.
  @Get('indicadores')
  @ApiOperation({ summary: 'Totais gerais dos filtros da lista de documentos, sem página' })
  @ApiResponse({ status: 200, description: 'Total, válidos, vencidos e confidenciais' })
  @ApiResponse({ status: 400, description: 'Invalid filter, or Fase in modo RED' })
  indicadores(
    @Query() query: QueryIndicadoresDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<DocumentosIndicadoresDto> {
    return this.documentsService.indicadores(query, user);
  }

  // Antes de `:id` para não ser capturada como id.
  @Get('lixeira')
  @Permissions('DOCUMENTS_DELETE')
  @ApiOperation({ summary: 'Listar documentos na Lixeira (restauráveis até a purga)' })
  @ApiResponse({ status: 200, description: 'Documentos na Lixeira' })
  async findAllNaLixeira(
    @Query() query: QueryLixeiraDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedLixeiraResponse> {
    const { data, total, page, limit } = await this.documentsService.findAllNaLixeira(query, user);
    return { data: data.map(toLixeiraResponse), total, page, limit };
  }

  @Get('exclusoes-pendentes')
  @SomenteGed()
  @Permissions('DOCUMENTS_APPROVE_DELETE')
  @ApiOperation({ summary: 'Listar pedidos de exclusão pendentes que o usuário pode decidir' })
  @ApiResponse({ status: 200, description: 'Documentos com Exclusão pendente' })
  @ApiResponse({ status: 403, description: 'Operation only available in modo GED' })
  async findAllComExclusaoPendente(
    @Query() query: QueryLixeiraDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PaginatedDocumentResponse> {
    const { data, total, page, limit } = await this.documentsService.findAllComExclusaoPendente(
      query,
      user,
    );
    const exibirCicloDeVida = await this.documentsService.exibeCicloDeVida();
    return {
      data: data.map((document) =>
        this.documentsService.toResponseDto(document, undefined, exibirCicloDeVida),
      ),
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
    const [resposta, podeAlterar, nomes] = await Promise.all([
      this.respostaCompleta(document),
      this.documentsService.alteravelPor(user),
      this.documentsService.nomesDoDocumento(id),
    ]);
    return { ...resposta, ...nomes, podeAlterar: podeAlterar(document) };
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download the document file' })
  @ApiResponse({ status: 200, description: 'File stream' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async download(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { document, stream } = await this.documentsService.getDownload(id, user);
    return entregarConteudo(res, document, stream);
  }

  @Post()
  @Permissions('DOCUMENTS_CREATE')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('arquivo', OPCOES_DO_CONTEUDO))
  @ApiOperation({ summary: 'Upload a new document' })
  @ApiResponse({ status: 201, description: 'Document created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid file, departamento, Classe or dossiê' })
  @ApiResponse({ status: 409, description: 'envioId already used by another document' })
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
    const resposta = {
      ...this.documentsService.toResponseDto(
        document,
        undefined,
        await this.documentsService.exibeCicloDeVida(),
      ),
      jaRegistrado,
    };
    if (jaRegistrado) return resposta;
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      dadosAnteriores: null,
      dadosNovos: {
        id: document.id,
        nome: document.nome,
        departamentoId: document.departamentoId,
        classeId: document.classeId,
        temporalidadeId: document.temporalidadeId,
        dossieId: document.dossieId,
        nivelAcesso: document.nivelAcesso,
        arquivoNome: document.arquivoNome,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return resposta;
  }

  @Patch(':id')
  @Permissions('DOCUMENTS_EDIT')
  @ApiOperation({ summary: 'Update document metadata' })
  @ApiResponse({ status: 200, description: 'Document updated successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 400, description: 'Invalid Classe or dossiê' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateDocumentDto,
  ): Promise<DocumentResponseDto> {
    const before = await this.documentsService.findOneParaAlterar(id, currentUser);
    const grantsBefore = await this.documentsService.getAccessGrants(id);
    const document = await this.documentsService.update(id, dto, currentUser);
    const grantsAfter = await this.documentsService.getAccessGrants(id);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_DOCUMENTO',
      entidade: 'Document',
      entidadeId: document.id,
      dadosAnteriores: {
        nome: before.nome,
        descricao: before.descricao,
        nivelAcesso: before.nivelAcesso,
        classeId: before.classeId,
        temporalidadeId: before.temporalidadeId,
        dossieId: before.dossieId,
        isActive: before.isActive,
        ...grantsBefore,
      },
      dadosNovos: {
        nome: document.nome,
        descricao: document.descricao,
        nivelAcesso: document.nivelAcesso,
        classeId: document.classeId,
        temporalidadeId: document.temporalidadeId,
        dossieId: document.dossieId,
        isActive: document.isActive,
        ...grantsAfter,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document, grantsAfter);
  }

  @Patch(':id/transferir')
  @SomenteGed()
  @Permissions('DOCUMENTS_EDIT')
  @ApiOperation({ summary: 'Transferir: Fase Corrente → Intermediária' })
  @ApiResponse({ status: 200, description: 'Document transferred successfully' })
  @ApiResponse({ status: 403, description: 'Operation only available in modo GED' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Document is not in Fase Corrente or has no Classe or Temporalidade' })
  async transferir(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentResponseDto> {
    const mudanca = await this.documentsService.transferir(id, currentUser);
    this.auditarMudancaDeFase('TRANSFERIR_DOCUMENTO', mudanca, req, currentUser);
    return this.documentsService.toResponseDto(mudanca.document);
  }

  @Patch(':id/recolher')
  @SomenteGed()
  @Permissions('DOCUMENTS_EDIT')
  @ApiOperation({ summary: 'Recolher: Fase Intermediária → Permanente (Guarda permanente)' })
  @ApiResponse({ status: 200, description: 'Document recolhido successfully' })
  @ApiResponse({ status: 403, description: 'Operation only available in modo GED' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({
    status: 409,
    description: 'Document is not in Fase Intermediária or its Destinação is not Guarda permanente',
  })
  async recolher(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentResponseDto> {
    const mudanca = await this.documentsService.recolher(id, currentUser);
    this.auditarMudancaDeFase('RECOLHER_DOCUMENTO', mudanca, req, currentUser);
    return this.documentsService.toResponseDto(mudanca.document);
  }

  @Patch(':id/adotar-temporalidade-vigente')
  @SomenteGed()
  @Permissions('DOCUMENTS_EDIT')
  @ApiOperation({ summary: 'Adotar a versão vigente da Temporalidade da Classe do documento' })
  @ApiResponse({ status: 200, description: 'Versão vigente adotada' })
  @ApiResponse({ status: 403, description: 'Operation only available in modo GED' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({
    status: 409,
    description: 'Document has no Classe, is Permanente or already has the versão vigente',
  })
  async adotarTemporalidadeVigente(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentResponseDto> {
    const { document, anterior } = await this.documentsService.adotarTemporalidadeVigente(
      id,
      currentUser,
    );
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ADOTAR_TEMPORALIDADE_VIGENTE',
      entidade: 'Document',
      entidadeId: document.id,
      dadosAnteriores: { ...anterior },
      dadosNovos: {
        temporalidadeId: document.temporalidadeId,
        temporalidadeVersao: document.temporalidade?.versao ?? null,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.documentsService.toResponseDto(document);
  }

  // Resposta de um Documento único: com as liberações de acesso (lidas agora, se não
  // vierem prontas) e o ciclo de vida conforme o Modo de uso.
  private async respostaCompleta(
    document: Document,
    grants?: LiberacoesDeAcesso,
  ): Promise<DocumentResponseDto> {
    return this.documentsService.toResponseDto(
      document,
      grants ?? (await this.documentsService.getAccessGrants(document.id)),
      await this.documentsService.exibeCicloDeVida(),
    );
  }

  // O histórico de Fases do Documento é a trilha destes registros de auditoria.
  private auditarMudancaDeFase(
    acao: 'TRANSFERIR_DOCUMENTO' | 'RECOLHER_DOCUMENTO',
    { document, anterior }: MudancaDeFase,
    req: HttpRequest,
    currentUser: JwtPayload,
  ): void {
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao,
      entidade: 'Document',
      entidadeId: document.id,
      dadosAnteriores: { ...anterior },
      dadosNovos: { fase: document.fase, faseDesde: toIsoDate(document.faseDesde) },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  // Exclusão direta: só no RED. No GED a exclusão passa pelo pedido aprovado (#44).
  @Delete(':id')
  @ExigeModoUso(MODO_USO.RED)
  @Permissions('DOCUMENTS_DELETE')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Excluir: envia o documento para a Lixeira (exige motivo)' })
  @ApiResponse({ status: 204, description: 'Documento enviado para a Lixeira' })
  @ApiResponse({ status: 400, description: 'Motivo não informado' })
  @ApiResponse({ status: 403, description: 'Modo GED, or document of another departamento' })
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
      entidadeId: id,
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
  @Permissions('DOCUMENTS_DELETE')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Pedir a exclusão de documento protocolado por erro (GED)' })
  @ApiResponse({ status: 201, description: 'Pedido registrado: documento com Exclusão pendente' })
  @ApiResponse({ status: 400, description: 'Motivo não informado' })
  @ApiResponse({ status: 403, description: 'Operation only available in modo GED' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 409, description: 'Pedido de exclusão já pendente' })
  async solicitarExclusao(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ExcluirDocumentDto,
  ): Promise<DocumentResponseDto> {
    const document = await this.documentsService.solicitarExclusao(id, dto.motivo, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'SOLICITAR_EXCLUSAO_DOCUMENTO',
      entidade: 'Document',
      entidadeId: id,
      dadosAnteriores: null,
      dadosNovos: {
        exclusaoSolicitadaEm: document.exclusaoSolicitadaEm,
        exclusaoSolicitadaPor: document.exclusaoSolicitadaPor,
        motivoExclusaoSolicitada: document.motivoExclusaoSolicitada,
      },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document);
  }

  @Post(':id/pedido-exclusao/aprovar')
  @SomenteGed()
  @Permissions('DOCUMENTS_APPROVE_DELETE')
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
      entidadeId: id,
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
  @Permissions('DOCUMENTS_APPROVE_DELETE')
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
  ): Promise<DocumentResponseDto> {
    const { document, anterior } = await this.documentsService.recusarExclusao(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'RECUSAR_EXCLUSAO_DOCUMENTO',
      entidade: 'Document',
      entidadeId: id,
      dadosAnteriores: pedidoDeExclusaoAuditado(anterior),
      dadosNovos: { motivoRecusa: dto.motivo },
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return this.respostaCompleta(document);
  }

  @Post(':id/restaurar')
  @Permissions('DOCUMENTS_DELETE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restaurar documento da Lixeira, ou cancelar seu pedido de exclusão pendente',
  })
  @ApiResponse({ status: 200, description: 'Documento restaurado ou pedido cancelado' })
  @ApiResponse({ status: 403, description: 'Document of another departamento' })
  @ApiResponse({ status: 404, description: 'Document not in the Lixeira' })
  async restaurar(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<DocumentResponseDto> {
    const { tipo, document, anterior } = await this.documentsService.restaurar(id, currentUser);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      entidade: 'Document',
      entidadeId: id,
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
    return this.respostaCompleta(document);
  }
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

function toLixeiraResponse(document: Document): DocumentoNaLixeiraResponseDto {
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
  });
}
