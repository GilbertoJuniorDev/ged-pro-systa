import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { RECUSA_DO_TOKEN } from '@ged/types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  // O 401 daqui diz que o pedido não chegou à rota, e a web pode repeti-lo com a sessão renovada.
  override handleRequest<TUser>(error: unknown, user: TUser | false): TUser {
    if (error && !(error instanceof UnauthorizedException)) throw error;
    if (error || !user) {
      throw new UnauthorizedException(
        { message: 'Sua sessão expirou. Entre novamente para continuar.', details: { recusa: RECUSA_DO_TOKEN } },
        { cause: error },
      );
    }
    return user;
  }
}
