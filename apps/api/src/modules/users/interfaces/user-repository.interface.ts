import type { User } from '@ged/database';

export interface IUserRepository {
  /** Com a senha, para o login. */
  findByEmail(email: string): Promise<User | null>;
  /** Como em `findAll`, com o perfil da empresa. */
  findById(id: string): Promise<User | null>;
  /** Mais recentes primeiro. */
  findAll(): Promise<User[]>;
  registrarAcesso(id: string): Promise<void>;
}
