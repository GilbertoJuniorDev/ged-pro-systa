import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuditAction, JwtPayload, SituacaoNaFila } from '@ged/types';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SomenteGed } from '../modo-uso/exige-modo-uso.decorator';
import { ExigeDepartamento } from '../acesso/exige-departamento';
import { adicionaisNaAuditoria } from '../acesso/departamentos-adicionais';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { ItemAuditado } from '../audit-logs/dto/create-audit-log.dto';
import { DossiesService } from '../dossies/dossies.service';
import { DossieResponseDto } from '../dossies/dto/dossie-response.dto';
import { DocumentsService } from '../documents/documents.service';
import type { DocumentResponseDto } from '../documents/dto/document-response.dto';
import { ClassificarDocumentosService } from './classificar-documentos.service';
import type { ItemClassificado } from './classificar-documentos.service';
import {
  ClassificacaoEmLoteResponseDto,
  ClassificarDocumentosDto,
} from './dto/classificar-documentos.dto';
import { QueryFilaDocumentosDto, QueryFilaDto } from './dto/query-fila.dto';

interface Pagina<T> {
  readonly data: T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

@ApiTags('classificar-documentos')
@ApiBearerAuth()
@Controller('classificar-documentos')
@UseGuards(JwtAuthGuard)
@SomenteGed()
export class ClassificarDocumentosController {
  constructor(
    private readonly classificarDocumentosService: ClassificarDocumentosService,
    private readonly dossiesService: DossiesService,
    private readonly documentsService: DocumentsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('dossies')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List Dossiês without Classe (fila Classificar documentos)' })
  @ApiResponse({ status: 200, description: 'Dossiês na fila' })
  @ApiResponse({ status: 400, description: 'Without the departamento' })
  @ApiResponse({ status: 403, description: 'Modo RED, no access to the departamento or missing permission' })
  async listarDossies(
    @Query() query: QueryFilaDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<Pagina<DossieResponseDto & SituacaoNaFila>> {
    const { data, total, page, limit } = await this.classificarDocumentosService.listarDossies(
      query,
      user,
    );
    const [counts, acoesDe] = await Promise.all([
      this.dossiesService.countDocumentsByDossie(
        data.map(({ item }) => item.id),
        user,
      ),
      this.dossiesService.acoesPara(user),
    ]);
    return {
      data: data.map(({ item, impedimento, diasSemClasse }) => ({
        ...new DossieResponseDto({ ...item, documentsCount: counts.get(item.id) ?? 0, acoes: acoesDe(item) }),
        impedimento,
        diasSemClasse,
      })),
      total,
      page,
      limit,
    };
  }

  @Get('documentos')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'List Documentos avulsos without Classe (fila Classificar documentos)' })
  @ApiResponse({ status: 200, description: 'Documentos na fila' })
  @ApiResponse({ status: 400, description: 'Without the departamento' })
  @ApiResponse({ status: 403, description: 'Modo RED, no access to the departamento or missing permission' })
  async listarDocumentos(
    @Query() query: QueryFilaDocumentosDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<Pagina<DocumentResponseDto & SituacaoNaFila>> {
    const { data, total, page, limit } = await this.classificarDocumentosService.listarDocumentos(
      query,
      user,
    );
    return {
      data: data.map(({ item, impedimento, diasSemClasse }) => ({
        ...this.documentsService.toResponseDto(item),
        impedimento,
        diasSemClasse,
      })),
      total,
      page,
      limit,
    };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Classify Dossiês and Documentos avulsos in lote' })
  @ApiResponse({ status: 201, description: 'Itens classificados, e os que ficaram de fora com o motivo' })
  @ApiResponse({ status: 400, description: 'Classe inválida/indisponível ou lote vazio' })
  @ApiResponse({ status: 403, description: 'Modo RED, or no item may be classified by the user' })
  @ApiResponse({ status: 404, description: 'No item is visible to the user' })
  @ApiResponse({ status: 409, description: 'No item can be classified' })
  async classificar(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: ClassificarDocumentosDto,
  ): Promise<ClassificacaoEmLoteResponseDto> {
    const { dossies, documentos, itensNaoClassificados } = await this.classificarDocumentosService.classificar(
      dto,
      currentUser,
    );
    const auditar = (acao: AuditAction, item: ItemClassificado, auditado: ItemAuditado) =>
      void this.auditLogsService.log({
        usuarioId: currentUser.sub,
        acao,
        ...auditado,
        entidadeId: item.depois.id,
        dadosAnteriores: {
          classeId: item.antes.classeId,
          temporalidadeId: item.antes.temporalidadeId,
          departamentoId: item.antes.departamentoId,
          ...(item.adicionais && { departamentosAdicionais: adicionaisNaAuditoria(item.adicionais.antes) }),
        },
        dadosNovos: {
          classeId: item.depois.classeId,
          temporalidadeId: item.depois.temporalidadeId,
          departamentoId: item.depois.departamentoId,
          ...(item.adicionais && { departamentosAdicionais: adicionaisNaAuditoria(item.adicionais.depois) }),
        },
        ipCliente: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
      });
    dossies.forEach((item) => auditar('CLASSIFICAR_DOSSIE', item, { entidade: 'Dossie' }));
    documentos.forEach((item) =>
      auditar('CLASSIFICAR_DOCUMENTO', item, { entidade: 'Document', nivelAcesso: item.depois.nivelAcesso }),
    );
    return new ClassificacaoEmLoteResponseDto({
      dossiesClassificados: dossies.length,
      documentosClassificados: documentos.length,
      itensNaoClassificados,
    });
  }
}
