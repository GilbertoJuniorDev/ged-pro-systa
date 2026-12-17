import type { EnderecamentoDto, NivelEnderecamento } from '@/types';
import {
  caminhoDoLocal,
  montarArvoreEnderecamento,
  niveisPermitidosSob,
  opcoesDeLocal,
} from './enderecamento';

function no(id: string, nivel: NivelEnderecamento, nome: string, paiId: string | null = null): EnderecamentoDto {
  return { id, nivel, nome, paiId, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
}

const SEDE = no('sede', 'PREDIO', 'Sede');
const ANEXO = no('anexo', 'PREDIO', 'Anexo');
const SALA_10 = no('s10', 'SALA', 'Sala 10', 'sede');
const SALA_2 = no('s2', 'SALA', 'Sala 2', 'sede');
const CAIXA = no('cx', 'CAIXA', 'Caixa 7', 's2');
const LOCAIS = [CAIXA, SALA_10, SEDE, SALA_2, ANEXO];

describe('montarArvoreEnderecamento', () => {
  it('ordena em pré-ordem, irmãos por nome (números em ordem natural), com a profundidade', () => {
    expect(montarArvoreEnderecamento(LOCAIS).map(({ local, profundidade }) => [local.id, profundidade])).toEqual([
      ['anexo', 0],
      ['sede', 0],
      ['s2', 1],
      ['cx', 2],
      ['s10', 1],
    ]);
  });
});

describe('caminhoDoLocal', () => {
  it('monta o caminho do prédio até o local', () => {
    expect(caminhoDoLocal('cx', LOCAIS)).toBe('Sede / Sala 2 / Caixa 7');
  });

  it('devolve null sem local ou para local desconhecido', () => {
    expect(caminhoDoLocal(null, LOCAIS)).toBeNull();
    expect(caminhoDoLocal('sumiu', LOCAIS)).toBeNull();
  });
});

describe('opcoesDeLocal', () => {
  it('oferece cada local com o caminho completo como rótulo, na ordem da árvore', () => {
    expect(opcoesDeLocal(LOCAIS).slice(0, 4)).toEqual([
      { value: 'anexo', label: 'Anexo' },
      { value: 'sede', label: 'Sede' },
      { value: 's2', label: 'Sede / Sala 2' },
      { value: 'cx', label: 'Sede / Sala 2 / Caixa 7' },
    ]);
  });
});

describe('niveisPermitidosSob', () => {
  it('permite qualquer nível na raiz e só níveis mais internos sob um local', () => {
    expect(niveisPermitidosSob(null)).toEqual(['PREDIO', 'SALA', 'ESTANTE', 'PRATELEIRA', 'CAIXA']);
    expect(niveisPermitidosSob('ESTANTE')).toEqual(['PRATELEIRA', 'CAIXA']);
    expect(niveisPermitidosSob('CAIXA')).toEqual([]);
  });
});
