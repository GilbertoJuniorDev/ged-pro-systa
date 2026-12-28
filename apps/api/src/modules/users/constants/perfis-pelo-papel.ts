import { ROLE } from '@ged/database';
import { PERFIL_PRONTO, type Role } from '@ged/types';

export interface PerfisPeloPapel {
  readonly perfilEmpresaId: string | null;
  /** Perfil em cada departamento. Nulo: acessa todos e não tem departamentos próprios. */
  readonly perfilDoDepartamentoId: string | null;
}

/**
 * Os perfis de quem é cadastrado pela tela, que ainda escolhe um papel: o mesmo critério com que a
 * migration deu perfis aos usuários existentes. Sai quando a tela passar a escolher os perfis.
 */
export function perfisPeloPapel(role: Role): PerfisPeloPapel {
  if (role === ROLE.VIEWER) {
    return { perfilEmpresaId: null, perfilDoDepartamentoId: PERFIL_PRONTO.CONSULTA };
  }
  return {
    perfilEmpresaId: role === ROLE.ADMIN ? PERFIL_PRONTO.ADMINISTRADOR : null,
    perfilDoDepartamentoId: null,
  };
}
