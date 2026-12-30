import type { User } from '@ged/database';

export interface IUserRepository {
  findByEmail(email: string): Promise<User | null>;
  /** Como em `findAll`, com o perfil da empresa. */
  findById(id: string): Promise<User | null>;
  /** Mais recentes primeiro. */
  findAll(): Promise<User[]>;
  /** Falso se a pessoa não existe ou ainda tem Convite pendente, que só ela aceita. */
  updatePassword(id: string, passwordHash: string): Promise<boolean>;
  registrarAcesso(id: string): Promise<void>;
}
