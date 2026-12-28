import type { JwtPayload } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';

/**
 * Para testes que não tratam de quem é a pessoa: vale o papel escrito no token de teste, sem banco.
 * Em produção o papel vem sempre do banco (`acesso-por-perfil.integration.spec.ts`).
 */
export const contaDoToken = {
  provide: ContaAtualService,
  useValue: { resolver: (token: JwtPayload): Promise<JwtPayload> => Promise.resolve(token) },
};
