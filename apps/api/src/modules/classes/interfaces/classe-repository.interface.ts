// Classe já com a restrição de departamentos resolvida (vazio = vale para todos).
export interface ClasseRecord {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly descricao: string | null;
  readonly isActive: boolean;
  readonly classeMaeId: string | null;
  readonly departamentoIds: readonly string[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateClasseData {
  readonly codigo: string;
  readonly nome: string;
  readonly descricao?: string | null;
  readonly isActive?: boolean;
  readonly classeMaeId?: string | null;
  readonly departamentoIds?: readonly string[];
}

export interface UpdateClasseData {
  readonly codigo?: string;
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly isActive?: boolean;
  readonly classeMaeId?: string | null;
  readonly departamentoIds?: readonly string[];
}

export interface ClasseQueryFilter {
  // Classes utilizáveis por este departamento: sem restrição ou restritas a ele.
  readonly departamentoId?: string;
  // Classes sem restrição ou restritas a algum destes departamentos (escopo do usuário).
  readonly allowedDepartamentoIds?: readonly string[];
}

export interface IClasseRepository {
  findAll(filter?: ClasseQueryFilter): Promise<ClasseRecord[]>;
  findById(id: string): Promise<ClasseRecord | null>;
  findByCodigo(codigo: string): Promise<ClasseRecord | null>;
  countFilhas(id: string): Promise<number>;
  create(data: CreateClasseData): Promise<ClasseRecord>;
  update(id: string, data: UpdateClasseData): Promise<ClasseRecord>;
  delete(id: string): Promise<void>;
}
