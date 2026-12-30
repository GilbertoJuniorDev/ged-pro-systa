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

  findByEmail(email: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }

  findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id }, relations: { perfilEmpresa: true } });
  }

  findAll(): Promise<User[]> {
    return this.repo.find({ order: { createdAt: 'DESC' }, relations: { perfilEmpresa: true } });
  }

  async updatePassword(id: string, passwordHash: string): Promise<boolean> {
    const { affected } = await this.repo.update({ id, convitePendente: false }, { passwordHash });
    return affected === 1;
  }

  async registrarAcesso(id: string): Promise<void> {
    await this.repo.update({ id }, { ultimoAcessoEm: new Date() });
  }
}
