import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { Document } from '@ged/database';
import { accessScopeSqlFragment, escopoDeEscritaSqlFragment } from './access-scope';
import { validadeSqlFragment, validadeSqlParams } from './validade';
import { DOCUMENT_RELATIONS } from './interfaces/document-repository.interface';
import type {
  IDocumentRepository,
  CreateDocumentData,
  UpdateDocumentData,
  DocumentQueryFilter,
  PaginatedDocuments,
  PedidoDeExclusaoLido,
} from './interfaces/document-repository.interface';

@Injectable()
export class DocumentsRepository implements IDocumentRepository {
  constructor(
    @InjectRepository(Document)
    private readonly repo: Repository<Document>,
  ) {}

  async findAll(filter: DocumentQueryFilter): Promise<PaginatedDocuments> {
    const page = filter.page ?? 1;
    const limit = Math.min(filter.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('document')
      .leftJoinAndSelect('document.classe', 'classe')
      .leftJoinAndSelect('document.temporalidade', 'temporalidade')
      .leftJoinAndSelect('document.dossie', 'dossie')
      .leftJoinAndSelect('dossie.classe', 'dossieClasse')
      .leftJoinAndSelect('dossie.arquivo', 'dossieArquivo')
      .leftJoinAndSelect('document.tipoDocumental', 'tipoDocumental')
      .orderBy('document.createdAt', 'DESC')
      .addOrderBy('document.id', 'DESC')
      .skip(skip)
      .take(limit);

    if (filter.lixeira) {
      qb.orderBy('document.excluidoEm', 'DESC').addOrderBy('document.id', 'DESC');
    }
    if (filter.exclusaoPendente) {
      qb.orderBy('document.exclusaoSolicitadaEm', 'ASC').addOrderBy('document.id', 'ASC');
    }
    this.aplicarFiltro(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: DocumentQueryFilter): Promise<number> {
    const qb = this.repo.createQueryBuilder('document').leftJoin('document.dossie', 'dossie');
    this.aplicarFiltro(qb, filter);
    return qb.getCount();
  }

  // Único predicado da lista, do total e dos indicadores: filtro novo entra aqui e vale nos
  // três. Requer os alias `document` e `dossie`.
  private aplicarFiltro(qb: SelectQueryBuilder<Document>, filter: DocumentQueryFilter): void {
    qb.andWhere(
      filter.lixeira ? 'document.excluido_em IS NOT NULL' : 'document.excluido_em IS NULL',
    );
    if (filter.exclusaoPendente) {
      qb.andWhere('document.exclusao_solicitada_em IS NOT NULL');
    }
    if (filter.departamentoId) {
      qb.andWhere(
        filter.incluirSemDepartamento
          ? '(document.departamento_id = :departamentoId OR document.departamento_id IS NULL)'
          : 'document.departamento_id = :departamentoId',
        { departamentoId: filter.departamentoId },
      );
    }
    if (filter.dossieId !== undefined) {
      qb.andWhere('document.dossie_id = :dossieId', { dossieId: filter.dossieId });
    }
    if (filter.semDossie) {
      qb.andWhere('document.dossie_id IS NULL');
    }
    if (filter.classeId) {
      // Documento avulso tem Classe própria; em Dossiê, vale a Classe do Dossiê.
      qb.andWhere('(document.classe_id = :classeId OR dossie.classe_id = :classeId)', {
        classeId: filter.classeId,
      });
    }
    if (filter.semClasse) {
      qb.andWhere('document.classe_id IS NULL');
    }
    if (filter.comClasse) {
      qb.andWhere('(document.classe_id IS NOT NULL OR dossie.classe_id IS NOT NULL)');
    }
    if (filter.fase) {
      qb.andWhere('document.fase = :fase', { fase: filter.fase });
    }
    if (filter.nivelAcesso) {
      qb.andWhere('document.nivelAcesso IN (:...niveisAcesso)', {
        niveisAcesso: filter.nivelAcesso,
      });
    }
    if (filter.validade) {
      qb.andWhere(validadeSqlFragment(filter.validade), validadeSqlParams());
    }
    if (filter.search) {
      qb.andWhere('(document.nome ILIKE :search OR document.arquivo_nome ILIKE :search)', {
        search: `%${filter.search}%`,
      });
    }
    if (filter.accessScope) {
      const { userId, userDepartamentoIds } = filter.accessScope;
      qb.andWhere(accessScopeSqlFragment('document'), { userDepartamentoIds, userId });
      if (filter.somenteAlteraveis) {
        qb.andWhere(escopoDeEscritaSqlFragment('document'), { userDepartamentoIds, userId });
      }
    }
  }

  findById(id: string): Promise<Document | null> {
    return this.repo.findOne({ where: { id }, relations: DOCUMENT_RELATIONS });
  }

  async create(data: CreateDocumentData): Promise<Document> {
    const document = this.repo.create(data);
    const saved = await this.repo.save(document);
    return this.repo.findOneOrFail({ where: { id: saved.id }, relations: DOCUMENT_RELATIONS });
  }

  async update(id: string, data: UpdateDocumentData): Promise<Document> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id }, relations: DOCUMENT_RELATIONS });
  }

  async atualizarSePedidoPendente(
    id: string,
    pedido: PedidoDeExclusaoLido,
    data: UpdateDocumentData,
  ): Promise<Document | null> {
    const qb = this.repo
      .createQueryBuilder()
      .update(Document)
      .set(data)
      .where('id = :id', { id })
      .andWhere('excluido_em IS NULL')
      // Date do JS tem milissegundos; timestamptz, microssegundos.
      .andWhere("date_trunc('milliseconds', exclusao_solicitada_em) = :solicitadaEm", {
        solicitadaEm: pedido.solicitadaEm,
      });
    if (pedido.solicitadaPor === null) {
      qb.andWhere('exclusao_solicitada_por IS NULL');
    } else {
      qb.andWhere('exclusao_solicitada_por = :solicitadaPor', {
        solicitadaPor: pedido.solicitadaPor,
      });
    }
    const { affected } = await qb.execute();
    if (affected !== 1) {
      return null;
    }
    return this.repo.findOneOrFail({ where: { id }, relations: DOCUMENT_RELATIONS });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  findExpiradosNaLixeira(limite: Date): Promise<Document[]> {
    return this.repo.find({ where: { excluidoEm: LessThan(limite) }, order: { excluidoEm: 'ASC' } });
  }
}
