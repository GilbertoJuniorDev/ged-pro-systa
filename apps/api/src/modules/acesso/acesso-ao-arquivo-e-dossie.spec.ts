import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE } from '@ged/types';
import { CASOS_DE_ARQUIVO, CASOS_DE_DOSSIE } from '../../../test/fixtures/acesso-aos-arquivos-e-dossies';
import { DEPARTAMENTOS, NOMES_DAS_PESSOAS, type NomeDaPessoa } from '../../../test/fixtures/acesso-aos-documentos';
import { acessoDaPessoa } from '../../../test/fixtures/acesso-da-pessoa';
import { podeNoArquivo, podeNoDossie } from './acesso-ao-arquivo-e-dossie';

const quem = (pode: (nome: NomeDaPessoa) => boolean): string[] => NOMES_DAS_PESSOAS.filter(pode).sort();

// O mesmo gabarito passa pelo espelho em SQL em `test/db/acesso-aos-arquivos-e-dossies.db-spec.ts`.
describe('podeNoDossie', () => {
  it.each(CASOS_DE_DOSSIE)('should let only the right people see and manage: $nome', ({ veem, podem }) => {
    const dossie = { departamentoId: DEPARTAMENTOS.dono };

    expect(quem((nome) => podeNoDossie(acessoDaPessoa(nome), 'VISUALIZAR', dossie))).toEqual([...veem].sort());
    for (const acao of ACOES_NO_DOSSIE) {
      const encontrados = quem((nome) => podeNoDossie(acessoDaPessoa(nome), acao, dossie));
      expect({ acao, podem: encontrados }).toEqual({ acao, podem: [...podem[acao]].sort() });
    }
  });
});

describe('podeNoArquivo', () => {
  it.each(CASOS_DE_ARQUIVO)('should let only the right people see and manage: $nome', ({ adicional, veem, podem }) => {
    const arquivo = {
      departamentoId: DEPARTAMENTOS.dono,
      departamentosAdicionais: adicional ? [{ departamentoId: DEPARTAMENTOS.adicional, tipo: adicional }] : [],
    };

    expect(quem((nome) => podeNoArquivo(acessoDaPessoa(nome), 'VISUALIZAR', arquivo))).toEqual([...veem].sort());
    for (const acao of ACOES_NO_ARQUIVO) {
      const encontrados = quem((nome) => podeNoArquivo(acessoDaPessoa(nome), acao, arquivo));
      expect({ acao, podem: encontrados }).toEqual({ acao, podem: [...podem[acao]].sort() });
    }
  });
});

// O que um departamento inativo guarda é visto pelas mesmas pessoas, e ninguém o altera.
describe('with a departamento inactive', () => {
  it.each(CASOS_DE_DOSSIE)('should show the Dossiê of it as before, with no action: $nome', ({ veem }) => {
    const dossie = { departamentoId: DEPARTAMENTOS.dono };
    const acesso = (nome: NomeDaPessoa) => acessoDaPessoa(nome, ['dono']);

    expect(quem((nome) => podeNoDossie(acesso(nome), 'VISUALIZAR', dossie))).toEqual([...veem].sort());
    for (const acao of ACOES_NO_DOSSIE) {
      expect({ acao, podem: quem((nome) => podeNoDossie(acesso(nome), acao, dossie)) }).toEqual({ acao, podem: [] });
    }
  });

  it.each(CASOS_DE_ARQUIVO)('should show the Arquivo as before, and act only where it still can: $nome', (caso) => {
    const arquivo = {
      departamentoId: DEPARTAMENTOS.dono,
      departamentosAdicionais: caso.adicional ? [{ departamentoId: DEPARTAMENTOS.adicional, tipo: caso.adicional }] : [],
    };
    for (const inativo of ['dono', 'adicional'] as const) {
      const acesso = (nome: NomeDaPessoa) => acessoDaPessoa(nome, [inativo]);
      expect(quem((nome) => podeNoArquivo(acesso(nome), 'VISUALIZAR', arquivo))).toEqual([...caso.veem].sort());
      for (const acao of ACOES_NO_ARQUIVO) {
        // O adicional inativo deixa só o que é do dono.
        const podem = inativo === 'dono' ? [] : caso.podem[acao === 'GERENCIAR_ARQUIVOS' ? 'REMOVER' : acao];
        const encontrados = quem((nome) => podeNoArquivo(acesso(nome), acao, arquivo));
        expect({ inativo, acao, podem: encontrados }).toEqual({ inativo, acao, podem: [...podem].sort() });
      }
    }
  });
});
