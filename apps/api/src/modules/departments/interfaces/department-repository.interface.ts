import type { Department } from '@ged/database';
import type { DepartmentColor, DepartmentIcon } from '@ged/types';
import type { Acesso } from '../../acesso/acesso';

export interface CreateDepartmentData {
  readonly nome: string;
  readonly sigla: string;
  readonly descricao?: string | null;
  readonly icone?: DepartmentIcon | null;
  readonly cor?: DepartmentColor | null;
  readonly responsavelId?: string | null;
}

export interface UpdateDepartmentData {
  readonly nome?: string;
  readonly sigla?: string;
  readonly descricao?: string | null;
  readonly icone?: DepartmentIcon | null;
  readonly cor?: DepartmentColor | null;
  readonly responsavelId?: string | null;
  readonly isActive?: boolean;
}

export type DepartmentComContagens = Department & {
  readonly usuariosCount: number;
  // Os que a pessoa vê, fora da Lixeira, como na lista de Documentos.
  readonly documentosCount: number;
  // Já há Arquivo.
  readonly siglaBloqueada: boolean;
};

export interface IDepartmentRepository {
  findAllComContagens(acesso: Acesso): Promise<DepartmentComContagens[]>;
  findById(id: string): Promise<Department | null>;
  findByName(nome: string): Promise<Department | null>;
  findBySigla(sigla: string): Promise<Department | null>;
  create(data: CreateDepartmentData): Promise<Department>;
}
