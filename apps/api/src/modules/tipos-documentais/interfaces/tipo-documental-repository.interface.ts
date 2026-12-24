import type { TipoDocumental } from '@ged/database';

export interface CreateTipoDocumentalData {
  readonly nome: string;
  readonly descricao?: string | null;
}

export interface UpdateTipoDocumentalData {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly isActive?: boolean;
}

export interface ITipoDocumentalRepository {
  findAll(): Promise<TipoDocumental[]>;
  findById(id: string): Promise<TipoDocumental | null>;
  // Sem distinção de maiúsculas: "Ofício" e "ofício" são o mesmo Tipo documental.
  findByNome(nome: string): Promise<TipoDocumental | null>;
  create(data: CreateTipoDocumentalData): Promise<TipoDocumental>;
  update(id: string, data: UpdateTipoDocumentalData): Promise<TipoDocumental>;
  delete(id: string): Promise<void>;
  emUsoPorDocumentos(id: string): Promise<boolean>;
}
