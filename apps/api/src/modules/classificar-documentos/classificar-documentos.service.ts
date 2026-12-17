import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Document, Dossie } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { DossiesService } from '../dossies/dossies.service';
import { DocumentsService } from '../documents/documents.service';
import { ClassesService } from '../classes/classes.service';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { resolveAccessScope } from '../documents/access-scope';
import type { PaginatedDossies } from '../dossies/interfaces/dossie-repository.interface';
import type { PaginatedDocuments } from '../documents/interfaces/document-repository.interface';

export interface FiltroFila {
  readonly departamentoId?: string;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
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
  ) {}

  listarDossies(filtro: FiltroFila, user: JwtPayload): Promise<PaginatedDossies> {
    return this.dossiesService.findAll({ ...filtro, semClasse: true }, user);
  }

  listarDocumentos(filtro: FiltroFila, user: JwtPayload): Promise<PaginatedDocuments> {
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
    }
    for (const documento of documentos) {
      if (documento.dossieId !== null || documento.classeId !== null) {
        throw new ConflictException(
          `O Documento "${documento.nome}" não está na fila Classificar documentos`,
        );
      }
    }

    const departamentoAdotado = documentos.some((d) => d.departamentoId === null)
      ? await this.departamentoAdotavel(lote.departamentoId, user)
      : undefined;
    const departamentos = new Set(
      [
        ...dossies.map((d) => d.departamentoId),
        ...documentos.map((d) => d.departamentoId ?? departamentoAdotado),
      ].filter((id): id is string => id !== undefined),
    );
    for (const departamentoId of departamentos) {
      await this.classesService.resolverClassificacao(lote.classeId, departamentoId);
    }

    const dossiesClassificados: ItemClassificado[] = [];
    for (const antes of dossies) {
      const { dossie } = await this.dossiesService.update(antes.id, { classeId: lote.classeId }, user);
      dossiesClassificados.push({ antes, depois: dossie });
    }
    const documentosClassificados: ItemClassificado[] = [];
    for (const antes of documentos) {
      const depois = await this.documentsService.update(
        antes.id,
        {
          classeId: lote.classeId,
          departamentoId: antes.departamentoId === null ? departamentoAdotado : undefined,
        },
        user,
      );
      documentosClassificados.push({ antes, depois });
    }
    return { dossies: dossiesClassificados, documentos: documentosClassificados };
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
