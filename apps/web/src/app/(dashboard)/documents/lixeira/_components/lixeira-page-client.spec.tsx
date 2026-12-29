import { render, screen, fireEvent, within } from '@testing-library/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import type { DocumentoNaLixeiraDto } from '@/types';
import { useLixeira, useRestaurarDocumento } from '@/hooks/use-lixeira';
import { usePermissions } from '@/hooks/use-permissions';
import { LixeiraPageClient } from './lixeira-page-client';

jest.mock('@/hooks/use-lixeira', () => ({
  useLixeira: jest.fn(),
  useRestaurarDocumento: jest.fn(),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: jest.fn(),
}));

jest.mock('@/hooks/use-departments', () => ({
  useAllDepartments: jest.fn().mockReturnValue({ data: [{ id: 'dept-1', nome: 'Financeiro' }] }),
}));

jest.mock('@/hooks/use-auth', () => ({
  useAuth: jest.fn().mockReturnValue({ user: { role: 'ADMIN', departamentoAtivo: { id: 'dept-1', nome: 'Financeiro' } } }),
}));

const mockRestaurar = jest.fn();

function item(overrides: Partial<DocumentoNaLixeiraDto> = {}): DocumentoNaLixeiraDto {
  return {
    id: 'doc-1',
    nome: 'Contrato de locação',
    numeroProtocolo: '2026/000042',
    arquivoNome: 'contrato.pdf',
    departamentoId: 'dept-1',
    nivelAcesso: 'RESTRITO',
    excluidoEm: '2026-12-01T12:00:00.000Z',
    motivoExclusao: 'Protocolado em duplicidade',
    excluidoPor: 'user-1',
    purgaEm: '2026-12-31T12:00:00.000Z',
    acoes: ['GERENCIAR_LIXEIRA'],
    ...overrides,
  };
}

function comPermissao(permissao: PermissaoDoDepartamento): void {
  (usePermissions as jest.Mock).mockReturnValue({ temNoDepartamento: (codigo: string) => codigo === permissao, temNaEmpresa: () => false });
}

beforeEach(() => {
  mockRestaurar.mockReset();
  comPermissao('GERENCIAR_LIXEIRA');
  (useRestaurarDocumento as jest.Mock).mockReturnValue({ mutate: mockRestaurar, isPending: false });
  (useLixeira as jest.Mock).mockReturnValue({
    data: { data: [item()], total: 1, page: 1, limit: 20 },
    isLoading: false,
    isError: false,
  });
});

describe('LixeiraPageClient', () => {
  it('lista os documentos excluídos com motivo e data da exclusão definitiva', () => {
    render(<LixeiraPageClient />);

    expect(screen.getByText('Contrato de locação')).toBeInTheDocument();
    expect(screen.getByText('2026/000042')).toBeInTheDocument();
    expect(screen.getByText('Protocolado em duplicidade')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getByText('31/12/2026')).toBeInTheDocument();
  });

  it('marca o documento sem departamento', () => {
    (useLixeira as jest.Mock).mockReturnValue({
      data: { data: [item({ departamentoId: null })], total: 1, page: 1, limit: 20 },
      isLoading: false,
      isError: false,
    });

    render(<LixeiraPageClient />);

    expect(screen.getByRole('row', { name: /Contrato de locação/ })).toHaveTextContent('Sem departamento');
  });

  it('restaura o documento após confirmação', () => {
    render(<LixeiraPageClient />);

    fireEvent.click(screen.getByRole('button', { name: 'Restaurar: Contrato de locação' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar documento' }));

    expect(mockRestaurar).toHaveBeenCalledWith('doc-1', expect.anything());
  });

  it('o que a pessoa vê e não pode restaurar aparece sem ação, e diz por quê', () => {
    (useLixeira as jest.Mock).mockReturnValue({
      data: { data: [item({ acoes: ['BAIXAR'] }), item({ id: 'doc-2', nome: 'Ofício' })], total: 2, page: 1, limit: 20 },
      isLoading: false,
      isError: false,
    });

    render(<LixeiraPageClient />);

    const linha = screen.getByRole('row', { name: /Contrato de locação/ });
    expect(linha).toHaveTextContent('Você não pode restaurar este documento.');
    expect(within(linha).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Ofício/ })).not.toHaveTextContent('Você não pode');
    expect(screen.getByRole('button', { name: 'Restaurar: Ofício' })).toBeEnabled();
  });

  it('mostra estado vazio quando a Lixeira está vazia', () => {
    (useLixeira as jest.Mock).mockReturnValue({
      data: { data: [], total: 0, page: 1, limit: 20 },
      isLoading: false,
      isError: false,
    });

    render(<LixeiraPageClient />);

    expect(screen.getByText('A Lixeira está vazia')).toBeInTheDocument();
  });

  it('não lista nada sem "Gerenciar a Lixeira", mesmo para quem exclui', () => {
    comPermissao('EXCLUIR');

    render(<LixeiraPageClient />);

    expect(screen.queryByText('Contrato de locação')).not.toBeInTheDocument();
    expect(screen.getByText(/permissão/i)).toBeInTheDocument();
    expect(useLixeira).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });
});
