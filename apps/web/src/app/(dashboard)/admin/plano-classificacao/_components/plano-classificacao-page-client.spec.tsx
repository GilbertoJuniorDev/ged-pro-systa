import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ClasseDto, TemporalidadeDto } from '@/types';
import { PlanoClassificacaoPageClient } from './plano-classificacao-page-client';

const mockUseClasses = jest.fn();
const mockUseTemporalidades = jest.fn();
const mutation = { mutate: jest.fn(), isPending: false };

jest.mock('@/hooks/use-classes', () => ({
  useClasses: () => mockUseClasses(),
  useTemporalidades: (classeId: string | null) => mockUseTemporalidades(classeId),
  useCreateClasse: () => mutation,
  useUpdateClasse: () => mutation,
  useDeleteClasse: () => mutation,
  usePublishTemporalidade: () => mutation,
}));

const mockUseModoUso = jest.fn();
jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => mockUseModoUso(),
}));

jest.mock('@/hooks/use-departments', () => ({
  useDepartments: () => ({ data: [] }),
}));

function classe(overrides: Partial<ClasseDto>): ClasseDto {
  return {
    id: 'id',
    codigo: '000',
    nome: 'Classe',
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: [],
    folha: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function versao(overrides: Partial<TemporalidadeDto>): TemporalidadeDto {
  return {
    id: 'v',
    classeId: 'folha',
    versao: 1,
    prazoCorrente: 2,
    prazoIntermediario: 5,
    unidade: 'ANOS',
    eventoInicio: 'ENCERRAMENTO_DOSSIE',
    destinacao: 'ELIMINACAO',
    baseLegal: null,
    observacao: null,
    vigenteDesde: '2026-02-01',
    criadoPor: null,
    createdAt: '2026-02-01T00:00:00Z',
    ...overrides,
  };
}

const PLANO: ClasseDto[] = [
  // A API ordena por código; a filha de 010 vem depois de 020 de propósito.
  classe({ id: 'mae', codigo: '010', nome: 'Administração geral', folha: false }),
  classe({ id: 'outra', codigo: '020', nome: 'Pessoal' }),
  classe({ id: 'folha', codigo: '010.1', nome: 'Normas', classeMaeId: 'mae' }),
];

describe('PlanoClassificacaoPageClient', () => {
  beforeEach(() => {
    mockUseTemporalidades.mockReset();
    mockUseClasses.mockReturnValue({ data: PLANO, isLoading: false, isError: false });
    mockUseTemporalidades.mockReturnValue({ data: [], isLoading: false, isError: false });
    mockUseModoUso.mockReturnValue({ isRed: false, isGed: true });
  });

  it('mostra as Classes em árvore, com a filha logo abaixo da mãe', () => {
    render(<PlanoClassificacaoPageClient />);

    const itens = within(screen.getByRole('list', { name: 'Plano de Classificação' }))
      .getAllByRole('button', { name: /^\d/ })
      .map((b) => b.textContent);
    expect(itens).toEqual([
      expect.stringContaining('010 — Administração geral'),
      expect.stringContaining('010.1 — Normas'),
      expect.stringContaining('020 — Pessoal'),
    ]);
  });

  it('mostra o histórico de versões e permite publicar nova versão numa Classe folha', () => {
    mockUseTemporalidades.mockImplementation((id: string | null) => ({
      data:
        id === 'folha'
          ? [
              versao({ id: 'v2', versao: 2, prazoCorrente: 24, unidade: 'MESES', vigenteDesde: '2026-06-01' }),
              versao({ id: 'v1', versao: 1 }),
            ]
          : [],
      isLoading: false,
      isError: false,
    }));
    render(<PlanoClassificacaoPageClient />);

    fireEvent.click(screen.getByRole('button', { name: /010\.1 — Normas/ }));

    expect(screen.getByText('Versão 2')).toBeInTheDocument();
    expect(screen.getByText('Vigente')).toBeInTheDocument();
    expect(screen.getByText('Versão 1')).toBeInTheDocument();
    expect(screen.getByText('24 meses')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publicar nova versão' })).toBeInTheDocument();
  });

  it('não oferece Temporalidade numa Classe que tem filhas', () => {
    render(<PlanoClassificacaoPageClient />);

    fireEvent.click(screen.getByRole('button', { name: /010 — Administração geral/ }));

    expect(screen.getByText(/só Classe folha tem Temporalidade/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publicar nova versão' })).not.toBeInTheDocument();
  });

  it('não mostra Temporalidade no modo RED, onde a Classe é só categoria', () => {
    mockUseModoUso.mockReturnValue({ isRed: true, isGed: false });
    render(<PlanoClassificacaoPageClient />);

    fireEvent.click(screen.getByRole('button', { name: /010\.1 — Normas/ }));

    expect(screen.queryByText('Temporalidade')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publicar nova versão' })).not.toBeInTheDocument();
    expect(mockUseTemporalidades).not.toHaveBeenCalledWith('folha');
  });
});
