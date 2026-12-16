import { fireEvent, render, screen } from '@testing-library/react';
import type { ClasseDto } from '@/types';
import { TemporalidadePageClient } from './temporalidade-page-client';

const mockUseClasses = jest.fn();
const mockUseTemporalidades = jest.fn();
const mutation = { mutate: jest.fn(), isPending: false };

jest.mock('@/hooks/use-classes', () => ({
  useClasses: () => mockUseClasses(),
  useTemporalidades: (classeId: string | null) => mockUseTemporalidades(classeId),
  usePublishTemporalidade: () => mutation,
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

describe('TemporalidadePageClient', () => {
  beforeEach(() => {
    mockUseClasses.mockReturnValue({
      data: [
        classe({ id: 'mae', codigo: '01', nome: 'Administração', folha: false }),
        classe({ id: 'folha', codigo: '01.1', nome: 'Contratos', classeMaeId: 'mae' }),
      ],
      isLoading: false,
      isError: false,
    });
    mockUseTemporalidades.mockReturnValue({ data: [], isLoading: false, isError: false });
  });

  it('lista as Classes folha e mostra a Temporalidade versionada da Classe escolhida', () => {
    render(<TemporalidadePageClient />);

    expect(screen.queryByRole('button', { name: /01 — Administração/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /01\.1 — Contratos/ }));

    expect(mockUseTemporalidades).toHaveBeenLastCalledWith('folha');
    expect(screen.getByRole('button', { name: 'Publicar nova versão' })).toBeInTheDocument();
    expect(screen.queryByText(/série/i)).not.toBeInTheDocument();
  });
});
