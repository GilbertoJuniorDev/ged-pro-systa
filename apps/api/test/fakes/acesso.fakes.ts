import { getDataSourceToken } from '@nestjs/typeorm';
import { Perfil, User } from '@ged/database';
import type { JwtPayload, PermissaoDaEmpresa } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { BancoFalso } from './banco.fakes';

/**
 * Para testes que não tratam de quem é a pessoa: vale o papel escrito no token de teste, sem banco.
 * Em produção o papel vem sempre do banco (`acesso-por-perfil.integration.spec.ts`).
 */
export const contaDoToken = {
  provide: ContaAtualService,
  useValue: {
    resolver: (token: JwtPayload): Promise<JwtPayload> => Promise.resolve(token),
    perfil: () => Promise.resolve({ permissoesDaEmpresa: [], departamentos: [] }),
  },
};

/** O banco em que cada pessoa dos tokens de teste, pelo `sub`, tem estas permissões da empresa. */
export function bancoComPermissoes(
  pessoas: Readonly<Record<string, readonly PermissaoDaEmpresa[] | 'SUPER_ADMIN'>>,
) {
  const banco = new BancoFalso();
  for (const [id, permissoes] of Object.entries(pessoas)) {
    if (permissoes === 'SUPER_ADMIN') {
      banco.inserir(User, { id, role: 'SUPER_ADMIN', isActive: true, perfilEmpresaId: null });
      continue;
    }
    const perfil = banco.inserir(Perfil, { nome: 'Da empresa', escopo: 'EMPRESA', permissoes: [...permissoes] });
    banco.inserir(User, { id, role: 'VIEWER', isActive: true, perfilEmpresaId: perfil.id });
  }
  return { provide: getDataSourceToken(), useValue: banco.dataSource };
}
