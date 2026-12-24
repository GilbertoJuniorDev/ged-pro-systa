import type { ConfigService } from '@nestjs/config';
import type { ThrottlerOptions } from '@nestjs/throttler';
import { limiteDeLoginPorPessoa } from '../modules/auth/limite-de-login';

/** Limites de requisições da API. Os de uma rota ficam no `@Throttle` dela. */
export function limitesDeRequisicao(config: ConfigService): ThrottlerOptions[] {
  const ttl = Number(config.get('THROTTLE_TTL'));
  const limit = Number(config.get('THROTTLE_LIMIT'));
  return [
    {
      ttl: Number.isFinite(ttl) && ttl > 0 ? ttl : 60_000,
      limit: Number.isFinite(limit) && limit > 0 ? limit : 100,
    },
    limiteDeLoginPorPessoa,
  ];
}
