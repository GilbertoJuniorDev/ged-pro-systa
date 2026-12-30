import type { EntityManager } from 'typeorm';
import { Department, Perfil, User, UserDepartment } from '@ged/database';
import type { CodigoPermissao, Escopo, JwtPayload } from '@ged/types';
import {
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  permissoesPorDepartamento,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { tornarSuperAdmin } from './super-admin';

/** Os departamentos e as pessoas do gabarito, com os seus perfis, no Postgres. */
export async function gravarPessoasDoGabarito(manager: EntityManager): Promise<void> {
  const criarPerfil = async (escopo: Escopo, permissoes: readonly CodigoPermissao[]): Promise<string> =>
    (await manager.save(Perfil, { nome: `Teste ${crypto.randomUUID()}`, escopo, permissoes: [...permissoes] })).id;

  for (const [nome, id] of Object.entries(DEPARTAMENTOS)) {
    await manager.insert(Department, { id, nome: `Acesso ${nome}`, sigla: `AC${nome.slice(0, 3).toUpperCase()}` });
  }
  for (const nome of NOMES_DAS_PESSOAS) {
    const { superAdmin, desativada, empresa } = pessoa(nome);
    await manager.insert(User, {
      id: idDaPessoa(nome),
      name: nome,
      email: `${idDaPessoa(nome)}@teste.local`,
      passwordHash: 'x',
      isActive: !desativada,
      perfilEmpresaId: empresa ? await criarPerfil('EMPRESA', empresa) : null,
    });
    if (superAdmin) await tornarSuperAdmin(manager, idDaPessoa(nome));
    for (const [departamentoId, permissoes] of permissoesPorDepartamento(nome)) {
      await manager.insert(UserDepartment, {
        usuarioId: idDaPessoa(nome),
        departamentoId,
        perfilId: await criarPerfil('DEPARTAMENTO', permissoes),
      });
    }
  }
}

export const tokenDaPessoa = (nome: NomeDaPessoa): JwtPayload => ({
  sub: idDaPessoa(nome),
  email: 'x@teste.local',
  superAdmin: false,
  departamentoAtivoId: idDoAtivo(nome),
});
