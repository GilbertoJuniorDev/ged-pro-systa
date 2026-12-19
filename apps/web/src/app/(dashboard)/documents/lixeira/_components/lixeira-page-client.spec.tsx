import { render, screen, fireEvent } from '@testing-library/react';
import type { DocumentoNaLixeiraDto } from '@/types';
import { useLixeira, useRestaurarDocumento } from '@/hooks/use-lixeira';
import { usePermissions } from '@/hooks/use-permissions';
import { LixeiraPageClient } from './lixeira-page-client';

jest.mock('@/hooks/use-lixeira', () => ({
  useLixeira: jest.fn(),
  useRestaurarDocumento: jest.fn(),
}));

jest.mock('@/hooks/use-permissions', () => ({
  isFullAccessRole: (role?: string) => role === 'ADMIN' || role === 'SUPER_ADMIN',
  usePermissions: jest.fn(),
}));

jest.mock('@/hooks/use-departments', () => ({
  useDepartments: jest.fn().mockReturnValue({ data: [{ id: 'dept-1', nome: 'Financeiro' }] }),
}));

jest.mock('@/hooks/use-auth', () => ({
  useAuth: jest.fn().mockReturnValue({ user: { role: 'ADMIN', selectedDepartmentId: 'dept-1', departamentos: [{ id: 'dept-1', nome: 'Financeiro' }] } }),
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
    ...overrides,
  };
}

function comPermissao(permitido: boolean): void {
  (usePermissions as jest.Mock).mockReturnValue({ hasPermission: () => permitido });
}

beforeEach(() => {
  mockRestaurar.mockReset();
  comPermissao(true);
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

  it('mostra estado vazio quando a Lixeira está vazia', () => {
    (useLixeira as jest.Mock).mockReturnValue({
      data: { data: [], total: 0, page: 1, limit: 20 },
      isLoading: false,
      isError: false,
    });

    render(<LixeiraPageClient />);

    expect(screen.getByText('A Lixeira está vazia')).toBeInTheDocument();
  });

  it('não lista nada sem a permissão de excluir documentos', () => {
    comPermissao(false);

    render(<LixeiraPageClient />);

    expect(screen.queryByText('Contrato de locação')).not.toBeInTheDocument();
    expect(screen.getByText(/permissão/i)).toBeInTheDocument();
    expect(useLixeira).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });
});
