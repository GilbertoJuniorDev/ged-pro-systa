import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DOCUMENT_FASE } from '@ged/database';
import type { Document, Dossie } from '@ged/database';
import { IMPEDIMENTO_CLASSIFICACAO } from '@ged/types';
import type {
  ImpedimentoClassificacao,
  ItemNaoClassificado,
  JwtPayload,
  LoteRecusadoDetails,
  SituacaoNaFila,
} from '@ged/types';
import { DossiesService } from '../dossies/dossies.service';
import { DocumentsService, toIsoDate } from '../documents/documents.service';
import { ClassesService } from '../classes/classes.service';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { resolveAccessScope } from '../documents/access-scope';
import { diasSemClasse } from './dias-sem-classe';
import { ClassificarEmLoteUseCase } from './use-cases/classificar-em-lote.use-case';

export interface FiltroFila {
  readonly departamentoId?: string;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface FiltroFilaDocumentos extends FiltroFila {
  // Com departamentoId: traz também os Documentos sem departamento.
  readonly incluirSemDepartamento?: boolean;
}

export interface ItemNaFila<T> extends SituacaoNaFila {
  readonly item: T;
}

export interface PaginaDaFila<T> {
  readonly data: readonly ItemNaFila<T>[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface ClassificacaoEmLote {
  readonly classeId: string;
  readonly dossieIds?: readonly string[];
  readonly documentIds?: readonly string[];
  // Adotado só por Documentos ainda sem departamento.
  readonly departamentoId?: string;
}

export interface ItemClassificado {
  readonly antes: Dossie | Document;
  readonly depois: Dossie | Document;
}

export interface ResultadoClassificacao {
  readonly dossies: readonly ItemClassificado[];
  readonly documentos: readonly ItemClassificado[];
}

/**
 * Fila Classificar documentos: Dossiês e Documentos avulsos sem Classe. No GED eles não
 * contam prazo nem podem ser transferidos até receberem uma Classe.
 */
@Injectable()
export class ClassificarDocumentosService {
  constructor(
    private readonly dossiesService: DossiesService,
    private readonly documentsService: DocumentsService,
    private readonly classesService: ClassesService,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly classificarEmLote: ClassificarEmLoteUseCase,
  ) {}

  // A fila mostra tudo o que o usuário lê, e cada item diz se `classificar` o aceitaria.
  async listarDossies(filtro: FiltroFila, user: JwtPayload): Promise<PaginaDaFila<Dossie>> {
    const pagina = await this.dossiesService.findAll({ ...filtro, semClasse: true }, user);
    const impedimentos = await this.dossiesService.impedimentosDeClassificacao(pagina.data);
    return {
      ...pagina,
      data: pagina.data.map((item) => ({
        item,
        impedimento: impedimentos.get(item.id) ?? null,
        diasSemClasse: diasSemClasse(item),
      })),
    };
  }

  async listarDocumentos(
    filtro: FiltroFilaDocumentos,
    user: JwtPayload,
  ): Promise<PaginaDaFila<Document>> {
    const pagina = await this.documentsService.findAll(
      { ...filtro, semDossie: true, semClasse: true },
      user,
    );
    const podeAlterar = await this.documentsService.alteravelPor(user);
    return {
      ...pagina,
      data: pagina.data.map((item) => ({
        item,
        impedimento: impedimentoDoDocumento(item, podeAlterar),
        diasSemClasse: diasSemClasse({
          createdAt: item.createdAt,
          semClasseDesde: item.semClasseDesde && toIsoDate(item.semClasseDesde),
        }),
      })),
    };
  }

  // Valida o lote inteiro antes de gravar: Classe indisponível para um dos departamentos
  // ou item fora da fila recusa tudo, sem classificar parte do lote. O erro lista em `details`
  // todos os itens que o impediram, e não só o primeiro.
  async classificar(lote: ClassificacaoEmLote, user: JwtPayload): Promise<ResultadoClassificacao> {
    const dossieIds = [...new Set(lote.dossieIds ?? [])];
    const documentIds = [...new Set(lote.documentIds ?? [])];
    if (dossieIds.length === 0 && documentIds.length === 0) {
      throw new BadRequestException('Selecione ao menos um Dossiê ou Documento');
    }

    const lidosDossies = await Promise.all(
      dossieIds.map((id) => tentar('dossie', id, () => this.dossieDaFila(id, user))),
    );
    const lidosDocumentos = await Promise.all(
      documentIds.map((id) => tentar('documento', id, () => this.documentoDaFila(id, user))),
    );
    const falhas = [...lidosDossies, ...lidosDocumentos].filter((lido) => 'erro' in lido);
    if (falhas.length > 0) {
      throw recusaDoLote(falhas);
    }
    const dossies = lidosDossies.flatMap((lido) => ('erro' in lido ? [] : [lido.valor]));
    const documentos = lidosDocumentos.flatMap((lido) => ('erro' in lido ? [] : [lido.valor]));

    const departamentoAdotado = documentos.some((d) => d.departamentoId === null)
      ? await this.departamentoAdotavel(lote.departamentoId, user)
      : undefined;
    const departamentoDe = (documento: Document): string => {
      const departamentoId = documento.departamentoId ?? departamentoAdotado;
      if (departamentoId === undefined) {
        throw new Error(`Documento ${documento.id} sem departamento a adotar`);
      }
      return departamentoId;
    };
    const departamentos = new Set([
      ...dossies.map((d) => d.departamentoId),
      ...documentos.map(departamentoDe),
    ]);
    // Versão vigente da Classe, já validada para cada departamento envolvido.
    const temporalidadePorDepartamento = new Map<string, string | null>();
    for (const departamentoId of departamentos) {
      const { temporalidadeId } = await this.classesService.resolverClassificacao(
        lote.classeId,
        departamentoId,
      );
      temporalidadePorDepartamento.set(departamentoId, temporalidadeId);
    }
    const temporalidadeDe = (departamentoId: string): string | null =>
      temporalidadePorDepartamento.get(departamentoId) ?? null;

    const gravado = await this.classificarEmLote.execute({
      dossies: dossies.map((dossie) => ({
        id: dossie.id,
        classeId: lote.classeId,
        temporalidadeId: temporalidadeDe(dossie.departamentoId),
      })),
      documentos: documentos.map((documento) => ({
        id: documento.id,
        classeId: lote.classeId,
        temporalidadeId: temporalidadeDe(departamentoDe(documento)),
        departamentoId: documento.departamentoId === null ? departamentoAdotado : undefined,
      })),
    });
    return {
      dossies: parear(dossies, gravado.dossies),
      documentos: parear(documentos, gravado.documentos),
    };
  }

  private async dossieDaFila(id: string, user: JwtPayload): Promise<Dossie> {
    const dossie = await this.dossiesService.findOne(id, user);
    if (dossie.classeId !== null) {
      throw new ConflictException(`O Dossiê "${dossie.nome}" já está classificado`);
    }
    await this.dossiesService.assertPodeReceberClasse(dossie);
    return dossie;
  }

  private async documentoDaFila(id: string, user: JwtPayload): Promise<Document> {
    const documento = await this.documentsService.findOneParaAlterar(id, user);
    if (documento.dossieId !== null || documento.classeId !== null) {
      throw new ConflictException(
        `O Documento "${documento.nome}" não está na fila Classificar documentos`,
      );
    }
    if (documento.fase !== DOCUMENT_FASE.CORRENTE) {
      throw new ConflictException(
        'Documento fora da Fase Corrente não pode mudar de classificação',
      );
    }
    return documento;
  }

  // Documento Protocolado sem departamento adota o informado, dentro do escopo do usuário.
  private async departamentoAdotavel(
    departamentoId: string | undefined,
    user: JwtPayload,
  ): Promise<string> {
    if (departamentoId === undefined) {
      throw new BadRequestException('Informe o departamento dos documentos sem departamento');
    }
    const scope = await resolveAccessScope(user, this.userDepartmentsService);
    if (scope !== null && !scope.userDepartamentoIds.includes(departamentoId)) {
      throw new ForbiddenException('Você não tem acesso a este departamento');
    }
    return departamentoId;
  }
}

interface Falha {
  readonly item: ItemNaoClassificado;
  readonly erro: HttpException;
}

async function tentar<T>(
  tipo: ItemNaoClassificado['tipo'],
  id: string,
  carregar: () => Promise<T>,
): Promise<{ readonly valor: T } | Falha> {
  try {
    return { valor: await carregar() };
  } catch (erro) {
    if (!(erro instanceof HttpException)) throw erro;
    return { item: { tipo, id, motivo: erro.message }, erro };
  }
}

// 404 só se nenhum item foi encontrado (ou alcançado); se algum foi, o lote conflita.
function recusaDoLote(falhas: readonly Falha[]): HttpException {
  const [primeira] = falhas;
  const corpo = {
    message:
      falhas.length === 1 && primeira
        ? primeira.item.motivo
        : `${falhas.length} itens do lote não podem ser classificados`,
    details: { itensNaoClassificados: falhas.map(({ item }) => item) } satisfies LoteRecusadoDetails,
  };
  return falhas.every(({ erro }) => erro instanceof NotFoundException)
    ? new NotFoundException(corpo)
    : new ConflictException(corpo);
}

function impedimentoDoDocumento(
  documento: Document,
  podeAlterar: (documento: Document) => boolean,
): ImpedimentoClassificacao | null {
  if (!podeAlterar(documento)) return IMPEDIMENTO_CLASSIFICACAO.SEM_ALCANCE;
  if (documento.fase !== DOCUMENT_FASE.CORRENTE) return IMPEDIMENTO_CLASSIFICACAO.FORA_DA_CORRENTE;
  return null;
}

// Estado antes e depois de cada item, na ordem do lote (para a auditoria).
function parear<T extends Dossie | Document>(
  antes: readonly T[],
  depois: readonly T[],
): ItemClassificado[] {
  return antes.map((item) => {
    const gravado = depois.find((d) => d.id === item.id);
    if (!gravado) {
      throw new Error(`Item ${item.id} classificado mas não recarregado`);
    }
    return { antes: item, depois: gravado };
  });
}
