import type { ThrottlerOptions } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthController } from './auth.controller';

/**
 * Tentativas de login por minuto de cada pessoa: o e-mail digitado, vindo de um IP. Só o IP não
 * serve, porque uma empresa inteira costuma sair pelo mesmo; só o e-mail deixaria qualquer um, de
 * longe, impedir a entrada de outro. O teto por IP, para quem tenta muitos e-mails, fica no
 * `@Throttle` da rota.
 */
export const limiteDeLoginPorPessoa: ThrottlerOptions = {
  name: 'login-por-pessoa',
  limit: 5,
  ttl: 60_000,
  skipIf: (contexto) => contexto.getHandler() !== AuthController.prototype.login,
  getTracker: (req) => pessoa(req as Request),
};

/** Roda antes da validação do corpo, que aqui ainda pode ser qualquer coisa. */
function pessoa({ ip, body }: Request): string {
  const email: unknown = (body as { email?: unknown } | undefined)?.email;
  return `${ip} ${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
}
