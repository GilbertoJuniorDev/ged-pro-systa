import type { Perfil } from '@ged/database';

export interface IPerfilRepository {
  /** Todos, da empresa e do departamento, por nome. */
  findAll(): Promise<Perfil[]>;
}
