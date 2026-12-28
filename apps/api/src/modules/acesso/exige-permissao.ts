import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { JwtPayload, PermissaoDaEmpresa } from '@ged/types';
import { lerAcesso, temNaEmpresa } from './acesso';

const SERVEM = 'permissoesDaEmpresaQueServem';

/** Lê o perfil da empresa no banco a cada pedido (ADR 0006). Use por `@ExigePermissao`. */
@Injectable()
export class PermissaoDaEmpresaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const servem = this.reflector.getAllAndOverride<readonly PermissaoDaEmpresa[]>(SERVEM, [
      context.getHandler(),
      context.getClass(),
    ]);
    const { user } = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    const acesso = user ? await lerAcesso(this.dataSource.manager, user.sub) : null;
    if (!acesso?.ativo || !servem.some((codigo) => temNaEmpresa(acesso, codigo))) {
      throw new ForbiddenException('Você não tem permissão para esta ação');
    }
    return true;
  }
}

/** Na rota ou no controller: só entra quem tem a permissão no perfil da empresa. Com várias, basta uma. */
export const ExigePermissao = (...servem: readonly [PermissaoDaEmpresa, ...PermissaoDaEmpresa[]]) =>
  applyDecorators(SetMetadata(SERVEM, servem), UseGuards(PermissaoDaEmpresaGuard));
