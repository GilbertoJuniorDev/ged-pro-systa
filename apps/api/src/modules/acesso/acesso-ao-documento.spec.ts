import { ACOES_NO_DOCUMENTO } from '@ged/types';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  quemPode,
} from '../../../test/fixtures/acesso-aos-documentos';
import { acessoDaPessoa } from '../../../test/fixtures/acesso-da-pessoa';
import { podeNoDocumento } from './acesso-ao-documento';

// O mesmo gabarito passa pelo espelho em SQL em `test/db/acesso-aos-documentos.db-spec.ts`.
describe('podeNoDocumento', () => {
  it.each(CASOS)('should let only the right people see, download and alter: $documento', (caso) => {
    const documento = {
      nivelAcesso: caso.nivel,
      departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
      criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
      departamentosAdicionais: caso.adicional
        ? [{ departamentoId: DEPARTAMENTOS.adicional, tipo: caso.adicional }]
        : [],
      pessoasLiberadas: (caso.liberadas ?? []).map(idDaPessoa),
      exclusaoPedidaPor: null,
    };

    for (const acao of ['VISUALIZAR', ...ACOES_NO_DOCUMENTO] as const) {
      const podem = NOMES_DAS_PESSOAS.filter((nome) => podeNoDocumento(acessoDaPessoa(nome), acao, documento));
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
        podeNoDocumento(acessoDaPessoa(nome), 'APROVAR_EXCLUSAO', { ...documento, exclusaoPedidaPor });

      expect(decide(idDaPessoa(nome))).toBe(false);
      expect(decide(idDaPessoa('só exclui no dono'))).toBe(true);
      // Quem pediu foi removido do sistema.
      expect(decide(null)).toBe(true);
    },
  );
});
