import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Not, Repository } from 'typeorm';
import { Document, type NivelAcesso } from '@ged/database';
import { exigirDestinos } from '../acesso/departamento-de-destino';
import { aplicarFiltroDeDocumentos } from './filtro-documentos';
import { DOCUMENT_RELATIONS } from './interfaces/document-repository.interface';
import type {
  IDocumentRepository,
  CreateDocumentData,
  UpdateDocumentData,
  ConsultaDeDocumentos,
  PaginatedDocuments,
  PedidoDeExclusaoLido,
  NomesDoDocumento,
} from './interfaces/document-repository.interface';

@Injectable()
export class DocumentsRepository implements IDocumentRepository {
  constructor(
    @InjectRepository(Document)
    private readonly repo: Repository<Document>,
  ) {}

  async findAll(filter: ConsultaDeDocumentos): Promise<PaginatedDocuments> {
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
      // Do autor, só o nome: nunca o e-mail nem o papel.
      .leftJoin('document.autor', 'autor')
      .addSelect(['autor.id', 'autor.name'])
      // E do departamento dono, quem compartilhou.
      .leftJoin('document.departamento', 'departamento')
      .addSelect(['departamento.id', 'departamento.nome'])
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
    aplicarFiltroDeDocumentos(qb, filter);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  count(filter: ConsultaDeDocumentos): Promise<number> {
    const qb = this.repo.createQueryBuilder('document').leftJoin('document.dossie', 'dossie');
    aplicarFiltroDeDocumentos(qb, filter);
    return qb.getCount();
  }

  findById(id: string): Promise<Document | null> {
    return this.repo.findOne({ where: { id }, relations: DOCUMENT_RELATIONS });
  }

  async findNomes(id: string): Promise<NomesDoDocumento> {
    const nomes = await this.repo
      .createQueryBuilder('document')
      .leftJoin('document.departamento', 'departamento')
      .leftJoin('document.autor', 'autor')
      .select('departamento.nome', 'departamentoNome')
      .addSelect('autor.name', 'protocoladoPor')
      .where('document.id = :id', { id })
      .getRawOne<NomesDoDocumento>();
    return nomes ?? { departamentoNome: null, protocoladoPor: null };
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

  async restaurarDaLixeira(id: string): Promise<Document | null> {
    return this.repo.manager.transaction(async (manager) => {
      const naLixeira = await manager.findOne(Document, { where: { id }, select: { id: true, departamentoId: true } });
      if (naLixeira?.departamentoId) await exigirDestinos(manager, [naLixeira.departamentoId]);
      const { affected } = await manager.update(
        Document,
        { id, excluidoEm: Not(IsNull()) },
        { excluidoEm: null, motivoExclusao: null, excluidoPor: null },
      );
      if (affected !== 1) {
        return null;
      }
      return manager.findOneOrFail(Document, { where: { id }, relations: DOCUMENT_RELATIONS });
    });
  }

  findExpiradosNaLixeira(limite: Date): Promise<Document[]> {
    const excluidoEm = LessThan(limite);
    return this.repo.find({
      // O que um departamento inativo guarda não se altera: fica na Lixeira até ele voltar.
      where: [
        { excluidoEm, departamentoId: IsNull() },
        { excluidoEm, departamento: { isActive: true } },
      ],
      order: { excluidoEm: 'ASC' },
    });
  }

  async apagarSeExpirado(id: string, limite: Date): Promise<NivelAcesso | null> {
    const { raw } = await this.repo
      .createQueryBuilder()
      .delete()
      .where({ id, excluidoEm: LessThan(limite) })
      .returning(['nivelAcesso'])
      .execute();
    const [apagado] = raw as { nivel_acesso: NivelAcesso }[];
    return apagado?.nivel_acesso ?? null;
  }
}
