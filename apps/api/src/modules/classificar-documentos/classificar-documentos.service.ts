import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DOCUMENT_FASE } from '@ged/database';
import type { Document, Dossie } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { DossiesService } from '../dossies/dossies.service';
import { DocumentsService } from '../documents/documents.service';
import { ClassesService } from '../classes/classes.service';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { resolveAccessScope } from '../documents/access-scope';
import type { PaginatedDossies } from '../dossies/interfaces/dossie-repository.interface';
import type { PaginatedDocuments } from '../documents/interfaces/document-repository.interface';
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

  listarDossies(filtro: FiltroFila, user: JwtPayload): Promise<PaginatedDossies> {
    return this.dossiesService.findAll({ ...filtro, semClasse: true }, user);
  }

  listarDocumentos(
    filtro: FiltroFilaDocumentos,
    user: JwtPayload,
  ): Promise<PaginatedDocuments> {
    return this.documentsService.findAll({ ...filtro, semDossie: true, semClasse: true }, user);
  }

  // Valida o lote inteiro antes de gravar: Classe indisponível para um dos departamentos
  // ou item fora da fila recusa tudo, sem classificar parte do lote.
  async classificar(lote: ClassificacaoEmLote, user: JwtPayload): Promise<ResultadoClassificacao> {
    const dossieIds = [...new Set(lote.dossieIds ?? [])];
    const documentIds = [...new Set(lote.documentIds ?? [])];
    if (dossieIds.length === 0 && documentIds.length === 0) {
      throw new BadRequestException('Selecione ao menos um Dossiê ou Documento');
    }

    const dossies = await Promise.all(dossieIds.map((id) => this.dossiesService.findOne(id, user)));
    const documentos = await Promise.all(
      documentIds.map((id) => this.documentsService.findOneParaAlterar(id, user)),
    );
    for (const dossie of dossies) {
      if (dossie.classeId !== null) {
        throw new ConflictException(`O Dossiê "${dossie.nome}" já está classificado`);
      }
      await this.dossiesService.assertPodeReceberClasse(dossie);
    }
    for (const documento of documentos) {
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
    }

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
