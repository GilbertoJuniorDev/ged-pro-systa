import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { papelAntigo } from './ponte-modelo-antigo';

/**
 * A pessoa do token como ela está no banco agora, a cada requisição. Quem foi desativado ou
 * excluído deixa de entrar na hora, e o papel é o que o perfil atual dá, não o do token.
 */
@Injectable()
export class ContaAtualService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async resolver({ sub, email }: JwtPayload): Promise<JwtPayload> {
    const usuario = await this.dataSource.manager.findOne(User, { where: { id: sub } });
    if (!usuario?.isActive) {
      throw new UnauthorizedException('Token de acesso inválido');
    }
    return { sub, email, role: papelAntigo(usuario) };
  }
}
