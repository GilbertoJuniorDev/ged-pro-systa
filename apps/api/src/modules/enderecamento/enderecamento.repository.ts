import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Arquivo, Enderecamento, type NivelEnderecamento } from '@ged/database';
import type {
  CreateEnderecamentoData,
  EnderecamentoRecord,
  IEnderecamentoRepository,
  UpdateEnderecamentoData,
} from './interfaces/enderecamento-repository.interface';

function toRecord(row: Enderecamento): EnderecamentoRecord {
  return {
    id: row.id,
    nivel: row.nivel,
    nome: row.nome,
    nomeNormalizado: row.nomeNormalizado,
    paiId: row.paiId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class EnderecamentoRepository implements IEnderecamentoRepository {
  constructor(
    @InjectRepository(Enderecamento)
    private readonly repo: Repository<Enderecamento>,
    @InjectRepository(Arquivo)
    private readonly arquivoRepo: Repository<Arquivo>,
  ) {}

  async findAll(): Promise<EnderecamentoRecord[]> {
    const rows = await this.repo.find({ order: { nomeNormalizado: 'ASC' } });
    return rows.map(toRecord);
  }

  async findById(id: string): Promise<EnderecamentoRecord | null> {
    const row = await this.repo.findOne({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async findIrmao(
    paiId: string | null,
    nivel: NivelEnderecamento,
    nomeNormalizado: string,
  ): Promise<EnderecamentoRecord | null> {
    const row = await this.repo.findOne({
      where: { paiId: paiId ?? IsNull(), nivel, nomeNormalizado },
    });
    return row ? toRecord(row) : null;
  }

  countFilhos(id: string): Promise<number> {
    return this.repo.count({ where: { paiId: id } });
  }

  countArquivos(id: string): Promise<number> {
    return this.arquivoRepo.count({ where: { enderecamentoId: id } });
  }

  async idsDaSubarvore(id: string): Promise<string[]> {
    const rows: { id: string }[] = await this.repo.query(
      `WITH RECURSIVE subarvore AS (
         SELECT "id" FROM "enderecamentos" WHERE "id" = $1
         UNION ALL
         SELECT e."id" FROM "enderecamentos" e JOIN subarvore s ON e."pai_id" = s."id"
       )
       SELECT "id" FROM subarvore`,
      [id],
    );
    return rows.map((row) => row.id);
  }

  async create(data: CreateEnderecamentoData): Promise<EnderecamentoRecord> {
    const saved = await this.repo.save(this.repo.create(data));
    return toRecord(saved);
  }

  async update(id: string, data: UpdateEnderecamentoData): Promise<EnderecamentoRecord> {
    await this.repo.update(id, data);
    return toRecord(await this.repo.findOneOrFail({ where: { id } }));
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }
}
