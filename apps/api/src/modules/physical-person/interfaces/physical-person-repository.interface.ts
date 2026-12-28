import type { PhysicalPerson } from '@ged/database';

export interface CreatePhysicalPersonData {
  readonly userId: string;
  readonly nome: string;
  readonly sobrenome: string;
  readonly cpf: string | null;
}

export interface UpdatePhysicalPersonData {
  readonly nome?: string;
  readonly sobrenome?: string;
  /** Ausente mantém o atual; nulo o retira. */
  readonly cpf?: string | null;
}

export interface IPhysicalPersonRepository {
  findByUserId(userId: string): Promise<PhysicalPerson | null>;
  findById(id: string): Promise<PhysicalPerson | null>;
  findByCpf(cpf: string): Promise<PhysicalPerson | null>;
  create(data: CreatePhysicalPersonData): Promise<PhysicalPerson>;
  update(id: string, data: UpdatePhysicalPersonData): Promise<PhysicalPerson>;
}
