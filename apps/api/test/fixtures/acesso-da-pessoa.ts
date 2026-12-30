import type { Acesso } from '@/modules/acesso/acesso';
import {
  DEPARTAMENTOS,
  idDaPessoa,
  idDoAtivo,
  permissoesPorDepartamento,
  pessoa,
  type Departamento,
  type NomeDaPessoa,
} from './acesso-aos-documentos';

/** O que a pessoa do gabarito pode, sem passar pelo banco. */
export function acessoDaPessoa(nome: NomeDaPessoa, inativos: readonly Departamento[] = []): Acesso {
  const { superAdmin = false, desativada = false, empresa } = pessoa(nome);
  const departamentosInativos = new Set<string>(inativos.map((departamento) => DEPARTAMENTOS[departamento]));
  const ativo = idDoAtivo(nome);
  return {
    departamentosInativos,
    usuarioId: idDaPessoa(nome),
    ativo: !desativada,
    superAdmin,
    empresa: empresa ? { id: 'e', nome: 'Da empresa', permissoes: empresa } : null,
    departamentos: new Map(
      permissoesPorDepartamento(nome).map(([id, permissoes]) => [id, { id: 'd', nome: 'Do departamento', permissoes }]),
    ),
    // A tela não trabalha num departamento inativo, e a API não o aceita como ativo.
    departamentoAtivoId: ativo !== undefined && departamentosInativos.has(ativo) ? undefined : ativo,
  };
}
