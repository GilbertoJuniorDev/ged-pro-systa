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
  DepartamentoAdicionalDto,
  ImpedimentoClassificacao,
  ItemNaoClassificado,
  JwtPayload,
  LoteRecusadoDetails,
  SituacaoNaFila,
} from '@ged/types';
import { abreFila, podeNoDestino } from '../acesso/acesso-ao-documento';
import { ContaAtualService } from '../acesso/conta-atual.service';
import type { Acesso } from '../acesso/acesso';
import { DossiesService } from '../dossies/dossies.service';
import { DocumentsService, toIsoDate, type AlcanceDoDocumento } from '../documents/documents.service';
import { ClassesService } from '../classes/classes.service';
import { diasSemClasse } from './dias-sem-classe';
import { ClassificarEmLoteUseCase } from './use-cases/classificar-em-lote.use-case';

export interface FiltroFila {
  readonly departamentoId: string;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface FiltroFilaDocumentos extends FiltroFila {
  // Traz também os Documentos sem departamento.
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

interface MudancaDosAdicionais {
  readonly antes: readonly DepartamentoAdicionalDto[];
  readonly depois: readonly DepartamentoAdicionalDto[];
}

export interface ItemClassificado {
  readonly antes: Dossie | Document;
  readonly depois: Dossie | Document;
  // Só se o departamento que o Documento recebeu era um dos adicionais dele.
  readonly adicionais?: MudancaDosAdicionais;
}

export interface ResultadoClassificacao {
  readonly dossies: readonly ItemClassificado[];
  readonly documentos: readonly ItemClassificado[];
  readonly itensNaoClassificados: readonly ItemNaoClassificado[];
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
    private readonly classificarEmLote: ClassificarEmLoteUseCase,
    private readonly contaAtual: ContaAtualService,
  ) {}

  // A fila mostra tudo o que a pessoa vê no departamento, e cada item diz se `classificar` o aceitaria.
  async listarDossies(filtro: FiltroFila, user: JwtPayload): Promise<PaginaDaFila<Dossie>> {
    await this.acessoAFila(user);
    const pagina = await this.dossiesService.findAll({ ...filtro, semClasse: true }, user);
    const impedimentos = await this.dossiesService.impedimentosDeClassificacao(pagina.data, user);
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
    const acesso = await this.acessoAFila(user);
    const pagina = await this.documentsService.findAll(
      { ...filtro, semDossie: true, semClasse: true },
      user,
    );
    const alcanceDe = await this.documentsService.alcanceDe(pagina.data, user);
    // Classificado, o Documento sem departamento entra no da fila.
    const recebe = podeNoDestino(acesso, 'PROTOCOLAR', filtro.departamentoId);
    return {
      ...pagina,
      data: pagina.data.map((item) => ({
        item,
        impedimento: impedimentoDoDocumento(item, alcanceDe(item), recebe),
        diasSemClasse: diasSemClasse({
          createdAt: item.createdAt,
          semClasseDesde: item.semClasseDesde && toIsoDate(item.semClasseDesde),
        }),
      })),
    };
  }

  private async acessoAFila(user: JwtPayload): Promise<Acesso> {
    const acesso = await this.contaAtual.acesso(user);
    if (!abreFila(acesso, 'CLASSIFICAR')) {
      throw new ForbiddenException('Você não tem permissão para classificar documentos');
    }
    return acesso;
  }

  // Cada item vale por si: o que a pessoa não pode classificar, ou já saiu da fila, fica de fora com o
  // motivo, e os demais são gravados juntos. Sem nenhum que possa, o erro lista todos em `details`. A
  // escolha errada (Classe indisponível a um dos departamentos, departamento por informar) recusa tudo.
  async classificar(lote: ClassificacaoEmLote, user: JwtPayload): Promise<ResultadoClassificacao> {
    const dossieIds = semRepetir(lote.dossieIds);
    const documentIds = semRepetir(lote.documentIds);
    if (dossieIds.length === 0 && documentIds.length === 0) {
      throw new BadRequestException('Selecione ao menos um Dossiê ou Documento');
    }

    const lidosDossies = await Promise.all(
      dossieIds.map((id) => tentar('dossie', id, () => this.dossieDaFila(id, user))),
    );
    const lidosDocumentos = await Promise.all(
      documentIds.map((id) => tentar('documento', id, () => this.documentoDaFila(id, lote.departamentoId, user))),
    );
    const falhas = [...lidosDossies, ...lidosDocumentos].filter((lido) => 'erro' in lido);
    const dossies = lidosDossies.flatMap((lido) => ('erro' in lido ? [] : [lido.valor]));
    const documentos = lidosDocumentos.flatMap((lido) => ('erro' in lido ? [] : [lido.valor]));

    if (dossies.length + documentos.length === 0) {
      throw recusaDoLote(falhas);
    }

    const departamentoDe = (documento: Document): string => {
      const departamentoId = documento.departamentoId ?? lote.departamentoId;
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

    const adicionais = await this.adicionaisQueMudam(documentos, lote.departamentoId);
    const gravado = await this.classificarEmLote.execute({
      dossies: dossies.map((dossie) => ({
        id: dossie.id,
        departamentoId: dossie.departamentoId,
        classeId: lote.classeId,
        temporalidadeId: temporalidadeDe(dossie.departamentoId),
      })),
      documentos: documentos.map((documento) => ({
        id: documento.id,
        departamentoId: documento.departamentoId,
        classeId: lote.classeId,
        temporalidadeId: temporalidadeDe(departamentoDe(documento)),
        recebeDepartamentoId: documento.departamentoId === null ? lote.departamentoId : undefined,
      })),
    });
    const saiu = ({ id }: { readonly id: string }) => gravado.sairamDaFila.has(id);
    const deFora = [
      ...falhas,
      ...dossies.filter(saiu).map(({ id }) => saiuDaFila('dossie', id)),
      ...documentos.filter(saiu).map(({ id }) => saiuDaFila('documento', id)),
    ];
    if (gravado.dossies.length + gravado.documentos.length === 0) throw recusaDoLote(deFora);
    return {
      dossies: parear(dossies.filter((d) => !saiu(d)), gravado.dossies),
      documentos: parear(documentos.filter((d) => !saiu(d)), gravado.documentos).map((item) => ({
        ...item,
        adicionais: adicionais.get(item.antes.id),
      })),
      itensNaoClassificados: deFora.map(({ item }) => item),
    };
  }

  // O departamento que um Documento recebe passa a ser o dono, e deixa os adicionais.
  private async adicionaisQueMudam(
    documentos: readonly Document[],
    departamentoId: string | undefined,
  ): Promise<ReadonlyMap<string, MudancaDosAdicionais>> {
    const mudam = new Map<string, MudancaDosAdicionais>();
    for (const { id } of documentos.filter((documento) => documento.departamentoId === null)) {
      const { departamentosAdicionais: antes } = await this.documentsService.getAccessGrants(id);
      const depois = antes.filter((adicional) => adicional.departamentoId !== departamentoId?.toLowerCase());
      if (depois.length < antes.length) mudam.set(id, { antes, depois });
    }
    return mudam;
  }

  private async dossieDaFila(id: string, user: JwtPayload): Promise<Dossie> {
    const dossie = await this.dossiesService.findOne(id, user);
    if (dossie.classeId !== null) {
      throw new ConflictException('O Dossiê já está classificado');
    }
    await this.dossiesService.assertPodeReceberClasse(dossie, user);
    return dossie;
  }

  private async documentoDaFila(
    id: string,
    departamentoId: string | undefined,
    user: JwtPayload,
  ): Promise<Document> {
    const documento = await this.documentsService.findOnePara(['CLASSIFICAR'], id, user);
    if (documento.departamentoId === null) {
      // Ao receber a Classe ele recebe também o departamento, e é protocolado lá.
      await this.documentsService.findOnePara(['MUDAR_DEPARTAMENTO'], id, user);
      if (departamentoId === undefined) {
        throw new BadRequestException('Informe o departamento dos documentos sem departamento');
      }
      await this.documentsService.assertPodeReceberDocumentos(departamentoId, user);
    }
    if (documento.dossieId !== null || documento.classeId !== null) {
      throw new ConflictException('O documento não está na fila Classificar documentos');
    }
    if (documento.fase !== DOCUMENT_FASE.CORRENTE) {
      throw new ConflictException(
        'Documento fora da Fase Corrente não pode mudar de classificação',
      );
    }
    return documento;
  }
}

interface Falha {
  readonly item: ItemNaoClassificado;
  readonly erro: HttpException;
}

/** Mudou entre a conferência do lote e a gravação. */
function saiuDaFila(tipo: ItemNaoClassificado['tipo'], id: string): Falha {
  const erro = new ConflictException(
    `${tipo === 'dossie' ? 'O Dossiê' : 'O documento'} não está mais na fila Classificar documentos: outra pessoa acabou de mudá-lo`,
  );
  return { item: { tipo, id, motivo: erro.message }, erro };
}

async function tentar<T>(
  tipo: ItemNaoClassificado['tipo'],
  id: string,
  carregar: () => Promise<T>,
): Promise<{ readonly valor: T } | Falha> {
  try {
    return { valor: await carregar() };
  } catch (erro) {
    // 400 é erro do pedido, e não deste item.
    if (!(erro instanceof HttpException) || erro instanceof BadRequestException) throw erro;
    return { item: { tipo, id, motivo: erro.message }, erro };
  }
}

const semRepetir = (ids: readonly string[] = []): string[] => [...new Set(ids.map((id) => id.toLowerCase()))];

// 404 só se a pessoa não vê nenhum, e 403 se não pode classificar nenhum; no resto, conflito.
function recusaDoLote(falhas: readonly Falha[]): HttpException {
  const [primeira] = falhas;
  const corpo = {
    message:
      falhas.length === 1 && primeira
        ? primeira.item.motivo
        : `${falhas.length} itens do lote não podem ser classificados`,
    details: { itensNaoClassificados: falhas.map(({ item }) => item) } satisfies LoteRecusadoDetails,
  };
  if (falhas.every(({ erro }) => erro instanceof NotFoundException)) return new NotFoundException(corpo);
  if (falhas.every(({ erro }) => erro instanceof ForbiddenException)) return new ForbiddenException(corpo);
  return new ConflictException(corpo);
}

function impedimentoDoDocumento(
  documento: Document,
  { acoes }: AlcanceDoDocumento,
  recebe: boolean,
): ImpedimentoClassificacao | null {
  const classifica = acoes.includes('CLASSIFICAR');
  if (documento.departamentoId === null) {
    if (!classifica || !acoes.includes('MUDAR_DEPARTAMENTO') || !recebe) return IMPEDIMENTO_CLASSIFICACAO.SEM_ALCANCE;
  } else if (!classifica) return IMPEDIMENTO_CLASSIFICACAO.SEM_PERMISSAO;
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
