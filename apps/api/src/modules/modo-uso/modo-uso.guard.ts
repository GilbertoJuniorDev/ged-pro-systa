import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ModoUso } from '@ged/database';
import { MODOS_USO_KEY } from './exige-modo-uso.decorator';
import { ModoUsoService } from './modo-uso.service';

/**
 * Guard global (APP_GUARD, depois do JwtAuthGuard): aplica `@ExigeModoUso`/`@SomenteGed`.
 * Rotas sem marcação passam sem consultar o modo.
 */
@Injectable()
export class ModoUsoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly modoUsoService: ModoUsoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const modos = this.reflector.getAllAndOverride<ModoUso[] | undefined>(MODOS_USO_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!modos || modos.length === 0) return true;

    if (await this.modoUsoService.permite(modos)) return true;

    throw new ForbiddenException(`Operação disponível apenas no modo ${modos.join(' ou ')}`);
  }
}
