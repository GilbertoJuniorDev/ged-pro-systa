import type { Department } from '@ged/database';
import type { DepartmentColor, DepartmentIcon } from '@ged/types';

export interface CreateDepartmentData {
  readonly nome: string;
  readonly sigla: string;
  readonly descricao?: string | null;
  readonly icone?: DepartmentIcon | null;
  readonly cor?: DepartmentColor | null;
}

export interface UpdateDepartmentData {
  readonly nome?: string;
  readonly sigla?: string;
  readonly descricao?: string | null;
  readonly icone?: DepartmentIcon | null;
  readonly cor?: DepartmentColor | null;
  readonly isActive?: boolean;
}

export type DepartmentComContagens = Department & {
  readonly usuariosCount: number;
  // Fora da Lixeira, como na lista de Documentos.
  readonly documentosCount: number;
};

export interface IDepartmentRepository {
  findAllComContagens(): Promise<DepartmentComContagens[]>;
  findAllActive(): Promise<Department[]>;
  findById(id: string): Promise<Department | null>;
  findByName(nome: string): Promise<Department | null>;
  findBySigla(sigla: string): Promise<Department | null>;
  create(data: CreateDepartmentData): Promise<Department>;
  update(id: string, data: UpdateDepartmentData): Promise<Department>;
  delete(id: string): Promise<void>;
}
