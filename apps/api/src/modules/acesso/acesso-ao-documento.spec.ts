import { ACOES_NO_DOCUMENTO } from '@ged/types';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  permissoesPorDepartamento,
  pessoa,
  quemPode,
  type NomeDaPessoa,
} from '../../../test/fixtures/acesso-aos-documentos';
import type { Acesso } from './acesso';
import { podeNoDocumento } from './acesso-ao-documento';

function acessoDe(nome: NomeDaPessoa): Acesso {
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

// O mesmo gabarito passa pelo espelho em SQL em `test/db/acesso-aos-documentos.db-spec.ts`.
describe('podeNoDocumento', () => {
  it.each(CASOS)('should let only the right people see, download and alter: $documento', (caso) => {
    const documento = {
      nivelAcesso: caso.nivel,
      departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
      criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
      departamentosAdicionais: caso.adicional ? [DEPARTAMENTOS.adicional] : [],
      pessoasLiberadas: (caso.liberadas ?? []).map(idDaPessoa),
      exclusaoPedidaPor: null,
    };

    for (const acao of ['VISUALIZAR', ...ACOES_NO_DOCUMENTO] as const) {
      const podem = NOMES_DAS_PESSOAS.filter((nome) => podeNoDocumento(acessoDe(nome), acao, documento));
      expect({ acao, podem: podem.sort() }).toEqual({ acao, podem: [...quemPode(caso, acao)].sort() });
    }
  });

  it.each(['gestor no dono', 'todos os departamentos', 'Super Admin'] as const)(
    'should never let %s decide the own pedido de exclusão',
    (nome) => {
      const documento = {
        nivelAcesso: 'RESTRITO',
        departamentoId: DEPARTAMENTOS.dono,
        criadoPor: null,
        departamentosAdicionais: [],
        pessoasLiberadas: [],
      } as const;
      const decide = (exclusaoPedidaPor: string | null) =>
        podeNoDocumento(acessoDe(nome), 'APROVAR_EXCLUSAO', { ...documento, exclusaoPedidaPor });

      expect(decide(idDaPessoa(nome))).toBe(false);
      expect(decide(idDaPessoa('só exclui no dono'))).toBe(true);
      // Quem pediu foi removido do sistema.
      expect(decide(null)).toBe(true);
    },
  );
});
