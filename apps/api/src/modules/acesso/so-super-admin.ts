import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UseGuards } from '@nestjs/common';
import type { JwtPayload } from '@ged/types';

/** `user` já é a conta como está no banco agora (`ContaAtualService.resolver`). Use por `@SoSuperAdmin`. */
@Injectable()
export class SoSuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    if (user?.superAdmin !== true) throw new ForbiddenException('Você não tem permissão para esta ação');
    return true;
  }
}

/** Na rota ou no controller: só a Systa. O que uma empresa pode fazer é `@ExigePermissao`. */
export const SoSuperAdmin = () => UseGuards(SoSuperAdminGuard);
