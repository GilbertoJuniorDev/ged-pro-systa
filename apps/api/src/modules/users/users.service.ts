import { BadRequestException, Injectable, Inject, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ROLE, RefreshToken, User } from '@ged/database';
import type { Role } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MudancaDeContasService } from '../perfis/concessao/mudanca-de-contas.service';
import type { IUserRepository, CreateUserData } from './interfaces/user-repository.interface';

export const USER_REPOSITORY = 'USER_REPOSITORY';

@Injectable()
export class UsersService {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly auditLogsService: AuditLogsService,
    private readonly mudancaDeContas: MudancaDeContasService,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findByEmail(email);
  }

  findById(id: string): Promise<User | null> {
    return this.userRepository.findById(id);
  }

  async findAll(currentUserRole: Role): Promise<User[]> {
    const users = await this.userRepository.findAll();
    if (currentUserRole !== ROLE.SUPER_ADMIN) {
      return users.filter((user) => user.role !== ROLE.SUPER_ADMIN);
    }
    return users;
  }

  create(data: CreateUserData): Promise<User> {
    return this.userRepository.create(data);
  }

  updatePassword(id: string, passwordHash: string): Promise<void> {
    return this.userRepository.updatePassword(id, passwordHash);
  }

  async remove(id: string, currentUserId: string): Promise<void> {
    if (id === currentUserId) {
      throw new BadRequestException('Não é possível excluir o próprio usuário');
    }
    // Antes da trava: dentro dela, só o `manager` lê, para não pedir outra conexão ao pool.
    const hasActions = await this.auditLogsService.hasLogsByUser(id);
    await this.mudancaDeContas.executar(currentUserId, async (manager) => {
      await this.exigirAlvo(manager, id);
      if (hasActions) {
        throw new BadRequestException(
          'Usuário possui ações registradas no sistema. Use a desativação em vez da exclusão.',
        );
      }
      await manager.delete(User, { id });
    });
  }

  async setActive(id: string, isActive: boolean, currentUserId: string): Promise<User> {
    if (id === currentUserId) {
      throw new BadRequestException('Não é possível alterar o status do próprio usuário');
    }
    const user = await this.mudancaDeContas.executar(currentUserId, async (manager) => {
      const alvo = await this.exigirAlvo(manager, id);
      await manager.update(User, { id }, { isActive });
      // Ao desativar, revoga todas as sessões ativas do usuário
      if (!isActive) await manager.delete(RefreshToken, { userId: id });
      return alvo;
    });
    return { ...user, isActive };
  }

  private async exigirAlvo(manager: EntityManager, id: string): Promise<User> {
    const user = await manager.findOne(User, { where: { id }, relations: { perfilEmpresa: true } });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    if (user.role === ROLE.SUPER_ADMIN) {
      throw new BadRequestException('Não é possível remover/desativar o Super Admin');
    }
    return user;
  }
}
