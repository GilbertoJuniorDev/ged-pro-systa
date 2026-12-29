import type { Acesso } from '@/modules/acesso/acesso';
import { idDaPessoa, idDoAtivo, permissoesPorDepartamento, pessoa, type NomeDaPessoa } from './acesso-aos-documentos';

/** O que a pessoa do gabarito pode, sem passar pelo banco. */
export function acessoDaPessoa(nome: NomeDaPessoa): Acesso {
  const { superAdmin = false, desativada = false, empresa } = pessoa(nome);
  return {
    usuarioId: idDaPessoa(nome),
    ativo: !desativada,
    superAdmin,
    empresa: empresa ? { id: 'e', nome: 'Da empresa', permissoes: empresa } : null,
    departamentos: new Map(
      permissoesPorDepartamento(nome).map(([id, permissoes]) => [id, { id: 'd', nome: 'Do departamento', permissoes }]),
    ),
    departamentoAtivoId: idDoAtivo(nome),
  };
}
