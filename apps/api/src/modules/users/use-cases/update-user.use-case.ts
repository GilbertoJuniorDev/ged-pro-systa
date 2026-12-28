import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ROLE, User } from '@ged/database';
import type { UpdateUserPayload } from '@ged/types';
import { DarPerfisService, type MudancaDePerfil } from '../../perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '../../perfis/concessao/mudanca-de-contas.service';

@Injectable()
export class UpdateUserUseCase {
  constructor(
    private readonly mudancaDeContas: MudancaDeContasService,
    private readonly darPerfis: DarPerfisService,
  ) {}

  /** Devolve os perfis que mudaram, para a Auditoria. */
  execute(autorId: string, id: string, { name, ...perfis }: UpdateUserPayload): Promise<MudancaDePerfil[]> {
    return this.mudancaDeContas.executar(autorId, async (manager, autor) => {
      const user = await manager.findOne(User, { where: { id } });
      if (!user) throw new NotFoundException('Usuário não encontrado');
      if (user.role === ROLE.SUPER_ADMIN && !autor.superAdmin && name !== undefined) {
        throw new ForbiddenException('Só um Super Admin altera os dados de outro');
      }
      if (name !== undefined) await manager.update(User, { id }, { name });
      return this.darPerfis.aplicar(manager, autor, user, perfis);
    });
  }
}
