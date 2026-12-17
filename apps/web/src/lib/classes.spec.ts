import type { ClasseDto } from '@/types';
import { classesSelecionaveis, rotuloClasse, rotuloClasseDoDocumento, rotuloClassePorId } from './classes';

function classe(overrides: Partial<ClasseDto> & Pick<ClasseDto, 'id' | 'codigo'>): ClasseDto {
  return {
    nome: `Classe ${overrides.codigo}`,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: [],
    folha: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const RAIZ = classe({ id: 'raiz', codigo: '01', folha: false });
const LIVRE = classe({ id: 'livre', codigo: '01.2', classeMaeId: 'raiz' });
const DO_FINANCEIRO = classe({ id: 'fin', codigo: '01.1', classeMaeId: 'raiz', departamentoIds: ['dept-fin'] });
const DO_RH = classe({ id: 'rh', codigo: '01.3', classeMaeId: 'raiz', departamentoIds: ['dept-rh'] });
const INATIVA = classe({ id: 'inativa', codigo: '01.4', classeMaeId: 'raiz', isActive: false });

const PLANO = [DO_RH, RAIZ, INATIVA, LIVRE, DO_FINANCEIRO];

describe('classesSelecionaveis', () => {
  it('oferece só Classes folha ativas, sem restrição ou restritas ao departamento, ordenadas por código', () => {
    expect(classesSelecionaveis(PLANO, 'dept-fin').map((c) => c.id)).toEqual(['fin', 'livre']);
  });

  it('sem departamento, oferece só as Classes folha que valem para todos', () => {
    expect(classesSelecionaveis(PLANO, undefined).map((c) => c.id)).toEqual(['livre']);
  });
});

describe('rotuloClasse', () => {
  it('mostra código e nome', () => {
    expect(rotuloClasse({ id: 'x', codigo: '01.1', nome: 'Contratos' })).toBe('01.1 — Contratos');
  });

  it('mostra "Não classificado" quando não há Classe', () => {
    expect(rotuloClasse(null)).toBe('Não classificado');
  });
});

describe('rotuloClasseDoDocumento', () => {
  it('documento avulso mostra a própria Classe', () => {
    expect(
      rotuloClasseDoDocumento({ classe: { id: 'x', codigo: '01.1', nome: 'Contratos' }, dossieId: null }),
    ).toBe('01.1 — Contratos');
  });

  it('documento em Dossiê mostra a Classe do Dossiê, que a API devolve no próprio documento', () => {
    expect(
      rotuloClasseDoDocumento({ classe: { id: 'y', codigo: '02.1', nome: 'Processos' }, dossieId: 'dossie-1' }),
    ).toBe('02.1 — Processos');
  });

  it('documento em Dossiê sem Classe aparece como não classificado', () => {
    expect(rotuloClasseDoDocumento({ classe: null, dossieId: 'dossie-1' })).toBe('Não classificado');
  });

  it('documento avulso sem Classe aparece como não classificado', () => {
    expect(rotuloClasseDoDocumento({ classe: null, dossieId: null })).toBe('Não classificado');
  });
});

describe('rotuloClassePorId', () => {
  it('resolve código e nome pelo id da Classe', () => {
    expect(rotuloClassePorId(PLANO, 'fin')).toBe('01.1 — Classe 01.1');
  });

  it('sem Classe, mostra "Não classificado"; Classe fora da lista, travessão', () => {
    expect(rotuloClassePorId(PLANO, null)).toBe('Não classificado');
    expect(rotuloClassePorId(PLANO, 'desconhecida')).toBe('—');
  });
});
