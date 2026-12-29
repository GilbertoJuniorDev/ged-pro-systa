import type { AcaoNoDocumento } from '@ged/types';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  permissoesPorDepartamento,
  pessoa,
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
    };
    const quem = (acao: 'VISUALIZAR' | AcaoNoDocumento) =>
      NOMES_DAS_PESSOAS.filter((nome) => podeNoDocumento(acessoDe(nome), acao, documento));

    expect(quem('VISUALIZAR').sort()).toEqual([...caso.veem].sort());
    expect(quem('BAIXAR').sort()).toEqual([...caso.baixam].sort());
    expect(quem('EDITAR_DOCUMENTOS').sort()).toEqual([...caso.editam].sort());
    expect(quem('GERENCIAR_NIVEL_ACESSO').sort()).toEqual([...caso.gerenciamNivel].sort());
  });
});
