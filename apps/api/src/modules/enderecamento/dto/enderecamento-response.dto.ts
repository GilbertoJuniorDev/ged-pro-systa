import type { NivelEnderecamento } from '@ged/database';
import type { EnderecamentoRecord } from '../interfaces/enderecamento-repository.interface';

export class EnderecamentoResponseDto {
  readonly id!: string;
  readonly nivel!: NivelEnderecamento;
  readonly nome!: string;
  readonly paiId!: string | null;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  constructor(record: EnderecamentoRecord) {
    this.id = record.id;
    this.nivel = record.nivel;
    this.nome = record.nome;
    this.paiId = record.paiId;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}
