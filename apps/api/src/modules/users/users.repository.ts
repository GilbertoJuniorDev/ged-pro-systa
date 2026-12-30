import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@ged/database';
import type { IUserRepository } from './interfaces/user-repository.interface';

@Injectable()
export class UsersRepository implements IUserRepository {
  constructor(
    @InjectRepository(User)
    private readonly repo: Repository<User>,
  ) {}

  /**
   * Sem distinguir maiúsculas. Contas antigas cujos e-mails só diferem por elas continuam separadas:
   * vale a que está escrita como o e-mail digitado, e nenhuma quando ele não é igual a nenhum deles.
   */
  async findByEmail(email: string): Promise<User | null> {
    const contas = await this.repo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getMany();
    return contas.find((conta) => conta.email === email) ?? (contas.length === 1 ? (contas[0] ?? null) : null);
  }

  findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id }, relations: { perfilEmpresa: true } });
  }

  findAll(): Promise<User[]> {
    return this.repo.find({ order: { createdAt: 'DESC' }, relations: { perfilEmpresa: true } });
  }

  async registrarAcesso(id: string): Promise<void> {
    await this.repo.update({ id }, { ultimoAcessoEm: new Date() });
  }
}
