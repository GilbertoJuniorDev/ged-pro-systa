import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';

/** Conteúdo de um token com assinatura e validade já conferidas, mas de finalidade desconhecida. */
type TokenClaims = Readonly<Partial<Record<keyof JwtPayload | 'scope' | 'aud', unknown>>>;

function isFilledString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  // Só o token de login autentica: ele identifica usuário, e-mail e papel, e não tem `scope`
  // nem `aud`, que marcam os tokens emitidos para outra finalidade.
  validate({ sub, email, role, scope, aud }: TokenClaims): JwtPayload {
    const validRole = Object.values(ROLE).find((value) => value === role);
    if (
      scope !== undefined ||
      aud !== undefined ||
      !isFilledString(sub) ||
      !isFilledString(email) ||
      validRole === undefined
    ) {
      throw new UnauthorizedException('Token de acesso inválido');
    }
    return { sub, email, role: validRole };
  }
}
