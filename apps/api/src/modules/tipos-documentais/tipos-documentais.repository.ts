import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Document, TipoDocumental } from '@ged/database';
import type {
  CreateTipoDocumentalData,
  ITipoDocumentalRepository,
  UpdateTipoDocumentalData,
} from './interfaces/tipo-documental-repository.interface';

@Injectable()
export class TiposDocumentaisRepository implements ITipoDocumentalRepository {
  constructor(
    @InjectRepository(TipoDocumental)
    private readonly repo: Repository<TipoDocumental>,
    @InjectRepository(Document)
    private readonly documentRepo: Repository<Document>,
  ) {}

  findAll(): Promise<TipoDocumental[]> {
    return this.repo.find({ order: { nome: 'ASC' } });
  }

  findById(id: string): Promise<TipoDocumental | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByNome(nome: string): Promise<TipoDocumental | null> {
    return this.repo
      .createQueryBuilder('t')
      .where('LOWER(t.nome) = LOWER(:nome)', { nome })
      .getOne();
  }

  create(data: CreateTipoDocumentalData): Promise<TipoDocumental> {
    return this.repo.save(this.repo.create(data));
  }

  async update(id: string, data: UpdateTipoDocumentalData): Promise<TipoDocumental> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id } });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  // Inclui documentos na Lixeira: a FK é RESTRICT até a purga definitiva.
  emUsoPorDocumentos(id: string): Promise<boolean> {
    return this.documentRepo.exists({ where: { tipoDocumentalId: id } });
  }
}
