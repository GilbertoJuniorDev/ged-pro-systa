import type { NivelEnderecamento } from '@ged/database';

export interface EnderecamentoRecord {
  readonly id: string;
  readonly nivel: NivelEnderecamento;
  readonly nome: string;
  readonly nomeNormalizado: string;
  readonly paiId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateEnderecamentoData {
  readonly nivel: NivelEnderecamento;
  readonly nome: string;
  readonly nomeNormalizado: string;
  readonly paiId: string | null;
}

export interface UpdateEnderecamentoData {
  readonly nome?: string;
  readonly nomeNormalizado?: string;
  readonly paiId?: string | null;
}

export interface IEnderecamentoRepository {
  findAll(): Promise<EnderecamentoRecord[]>;
  findById(id: string): Promise<EnderecamentoRecord | null>;
  // Irmão (mesmo pai e nível) com o mesmo nome normalizado, se houver.
  findIrmao(
    paiId: string | null,
    nivel: NivelEnderecamento,
    nomeNormalizado: string,
  ): Promise<EnderecamentoRecord | null>;
  countFilhos(id: string): Promise<number>;
  // Arquivos que apontam diretamente para o nó.
  countArquivos(id: string): Promise<number>;
  // O próprio nó e todos os seus sublocais.
  idsDaSubarvore(id: string): Promise<string[]>;
  create(data: CreateEnderecamentoData): Promise<EnderecamentoRecord>;
  update(id: string, data: UpdateEnderecamentoData): Promise<EnderecamentoRecord>;
  delete(id: string): Promise<void>;
}
