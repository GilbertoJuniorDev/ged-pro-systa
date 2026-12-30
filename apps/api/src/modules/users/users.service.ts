import { BadRequestException, ConflictException, ForbiddenException, Injectable, Inject, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ROLE, RefreshToken, User } from '@ged/database';
import type { AcaoNaConta, JwtPayload } from '@ged/types';
import { lerAcesso, type Acesso } from '../acesso/acesso';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { novoConvite } from '../convites/codigo-do-convite';
import { lerModoUso } from '../modo-uso/ler-modo-uso';
import { MudancaDeContasService } from '../perfis/concessao/mudanca-de-contas.service';
import { nomesDasPermissoes, permissoesQueFaltamParaAgirNaConta } from '../perfis/concessao/regras-de-concessao';
import type { IUserRepository } from './interfaces/user-repository.interface';

export const USER_REPOSITORY = 'USER_REPOSITORY';

type QuemVe = Pick<JwtPayload, 'superAdmin'>;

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

  async findAll(quemVe: QuemVe): Promise<User[]> {
    const users = await this.userRepository.findAll();
    return users.filter((user) => this.podeVer(quemVe, user));
  }

  /** Nulo também para quem a lista não mostra. */
  async findVisivel(id: string, quemVe: QuemVe): Promise<User | null> {
    const user = await this.userRepository.findById(id);
    return user && this.podeVer(quemVe, user) ? user : null;
  }

  updatePassword(id: string, passwordHash: string): Promise<boolean> {
    return this.userRepository.updatePassword(id, passwordHash);
  }

  registrarAcesso(id: string): Promise<void> {
    return this.userRepository.registrarAcesso(id);
  }

  /** Troca o Convite por um novo; o link anterior deixa de valer. O código só pode ir para o e-mail. */
  async renovarConvite(id: string, currentUserId: string): Promise<{ readonly user: User; readonly codigo: string }> {
    const { codigo, campos } = novoConvite();
    const user = await this.mudancaDeContas.executar(currentUserId, async (manager, autor) => {
      const alvo = await this.exigirAlvo(manager, autor, id);
      await this.exigirPoderAgirNaConta(manager, 'convidar', autor, alvo);
      // O critério confere de novo: a pessoa pode estar aceitando o Convite agora mesmo.
      const { affected } = await manager.update(User, { id: alvo.id, isActive: true, convitePendente: true }, campos);
      if (affected !== 1) {
        throw new ConflictException(
          alvo.isActive ? 'Esta pessoa já aceitou o Convite' : 'Ative o usuário antes de reenviar o Convite',
        );
      }
      return alvo;
    });
    return { user, codigo };
  }

  async remove(id: string, currentUserId: string): Promise<void> {
    // Antes da trava: dentro dela, só o `manager` lê, para não pedir outra conexão ao pool.
    const hasActions = await this.auditLogsService.hasLogsByUser(id);
    await this.mudancaDeContas.executar(currentUserId, async (manager, autor) => {
      const alvo = await this.exigirAlvo(manager, autor, id);
      if (alvo.id === autor.usuarioId) {
        throw new BadRequestException('Não é possível excluir o próprio usuário');
      }
      await this.exigirPoderAgirNaConta(manager, 'excluir', autor, alvo);
      if (hasActions) {
        throw new BadRequestException(
          'Usuário possui ações registradas no sistema. Use a desativação em vez da exclusão.',
        );
      }
      await manager.delete(User, { id });
    });
  }

  async setActive(id: string, isActive: boolean, currentUserId: string): Promise<User> {
    const user = await this.mudancaDeContas.executar(currentUserId, async (manager, autor) => {
      const alvo = await this.exigirAlvo(manager, autor, id);
      if (alvo.id === autor.usuarioId) {
        throw new BadRequestException('Não é possível alterar o status do próprio usuário');
      }
      await this.exigirPoderAgirNaConta(manager, isActive ? 'ativar' : 'desativar', autor, alvo);
      await manager.update(User, { id }, { isActive });
      // Ao desativar, revoga todas as sessões ativas do usuário
      if (!isActive) await manager.delete(RefreshToken, { userId: id });
      return alvo;
    });
    return { ...user, isActive };
  }

  /** A conta da Systa só aparece para ela. */
  private podeVer(quemVe: QuemVe, { role }: User): boolean {
    return quemVe.superAdmin || role !== ROLE.SUPER_ADMIN;
  }

  private async exigirPoderAgirNaConta(
    manager: EntityManager,
    acao: AcaoNaConta,
    autor: Acesso,
    alvo: User,
  ): Promise<void> {
    const acessoDoAlvo = await lerAcesso(manager, alvo.id);
    const faltam = acessoDoAlvo ? permissoesQueFaltamParaAgirNaConta(acao, autor, acessoDoAlvo) : [];
    if (faltam.length === 0) return;
    throw new ForbiddenException(
      `Você não pode agir na conta de ${alvo.name}, que tem permissões que você não tem: ${nomesDasPermissoes(faltam, await lerModoUso(manager))}.`,
    );
  }

  /** Compare quem age com o `id` devolvido, e não com o do pedido, que pode vir em maiúsculas. */
  private async exigirAlvo(manager: EntityManager, autor: Acesso, id: string): Promise<User> {
    const user = await manager.findOne(User, { where: { id }, relations: { perfilEmpresa: true } });
    if (!user || (user.role === ROLE.SUPER_ADMIN && !autor.superAdmin)) throw new NotFoundException('Usuário não encontrado');
    if (user.role === ROLE.SUPER_ADMIN) {
      throw new BadRequestException('Não é possível remover/desativar o Super Admin');
    }
    return user;
  }
}
