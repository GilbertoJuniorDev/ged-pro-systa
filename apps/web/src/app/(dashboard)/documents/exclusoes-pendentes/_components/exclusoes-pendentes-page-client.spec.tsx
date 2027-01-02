import { render, screen, fireEvent, within } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import {
  useAprovarExclusao,
  useExclusoesPendentes,
  useRecusarExclusao,
} from '@/hooks/use-exclusao-pendente';
import { usePermissions } from '@/hooks/use-permissions';
import { ExclusoesPendentesPageClient } from './exclusoes-pendentes-page-client';

jest.mock('@/hooks/use-exclusao-pendente', () => ({
  useExclusoesPendentes: jest.fn(),
  useAprovarExclusao: jest.fn(),
  useRecusarExclusao: jest.fn(),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: jest.fn(),
}));

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: jest.fn().mockReturnValue({ isGed: true, isRed: false }),
}));

jest.mock('@/hooks/use-departments', () => ({
  useAllDepartments: jest.fn().mockReturnValue({ data: [{ id: 'dept-1', nome: 'Financeiro' }] }),
}));

jest.mock('@/hooks/use-auth', () => ({
  useAuth: jest.fn().mockReturnValue({ user: { id: 'eu', departamentoAtivo: { id: 'dept-1', nome: 'Financeiro' } } }),
}));

/** As ações ficam no menu da linha. */
function escolher(acao: string, nome = 'Contrato de locação'): void {
  fireEvent.click(screen.getByRole('button', { name: `Ações de ${nome}` }));
  fireEvent.click(screen.getByRole('menuitem', { name: acao }));
}

const mockAprovar = jest.fn();
const mockRecusar = jest.fn();

function pedido(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato de locação',
    descricao: null,
    validade: null,
    vencido: false,
    nivelAcesso: 'RESTRITO', fundamento: null, fundamentoTexto: null,
    departamentoId: 'dept-1',
    classeId: null,
    classe: null,
    dossieId: null,
    numeroProtocolo: '2026/000042',
    hashSha256: null,
    dataDocumento: '2026-12-01',
    origem: null,
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 10,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    departamentosAdicionais: [],
    acessoUsuarioIds: [],
    exclusaoPendente: {
      solicitadaEm: '2026-12-10T12:00:00.000Z',
      solicitadaPor: 'outro',
      motivo: 'Protocolado por erro',
    },
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    acoes: ['APROVAR_EXCLUSAO'],
    ...overrides,
  };
}

function comPermissao(permitido: boolean): void {
  (usePermissions as jest.Mock).mockReturnValue({ temNoDepartamento: () => permitido, temNaEmpresa: () => false });
}

function listar(itens: DocumentDto[]): void {
  (useExclusoesPendentes as jest.Mock).mockReturnValue({
    data: { data: itens, total: itens.length, page: 1, limit: 20 },
    isLoading: false,
    isError: false,
  });
}

beforeEach(() => {
  mockAprovar.mockReset();
  mockRecusar.mockReset();
  comPermissao(true);
  (useAprovarExclusao as jest.Mock).mockReturnValue({ mutate: mockAprovar, isPending: false });
  (useRecusarExclusao as jest.Mock).mockReturnValue({ mutate: mockRecusar, isPending: false });
  listar([pedido()]);
});

describe('ExclusoesPendentesPageClient', () => {
  it('lista os pedidos com protocolo, motivo e data do pedido', () => {
    render(<ExclusoesPendentesPageClient />);

    expect(screen.getByText('Contrato de locação')).toBeInTheDocument();
    expect(screen.getByText('2026/000042')).toBeInTheDocument();
    expect(screen.getByText('Protocolado por erro')).toBeInTheDocument();
    expect(screen.getByText('10/12/2026')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Departamento' })).not.toBeInTheDocument();
  });

  it('marca o documento sem departamento, que também pode ser decidido', () => {
    listar([pedido({ departamentoId: null })]);

    render(<ExclusoesPendentesPageClient />);

    expect(screen.getByRole('row', { name: /Contrato de locação/ })).toHaveTextContent('Sem departamento');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Contrato de locação' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Recusar', 'Aprovar']);
  });

  it('aprova o pedido após confirmação', () => {
    render(<ExclusoesPendentesPageClient />);

    escolher('Aprovar');
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar exclusão' }));

    expect(mockAprovar).toHaveBeenCalledWith('doc-1', expect.anything());
  });

  it('recusa o pedido exigindo motivo', () => {
    render(<ExclusoesPendentesPageClient />);

    escolher('Recusar');
    const confirmar = screen.getByRole('button', { name: 'Recusar pedido' });
    expect(confirmar).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Motivo da recusa'), {
      target: { value: ' Documento válido ' },
    });
    fireEvent.click(confirmar);

    expect(mockRecusar).toHaveBeenCalledWith(
      { id: 'doc-1', motivo: 'Documento válido' },
      expect.anything(),
    );
  });

  it('mantém a janela e o motivo quando a recusa falha, e fecha quando dá certo', () => {
    render(<ExclusoesPendentesPageClient />);
    escolher('Recusar');
    const motivo = screen.getByLabelText('Motivo da recusa');
    fireEvent.change(motivo, { target: { value: 'Documento válido' } });

    mockRecusar.mockImplementationOnce((_input, opcoes) => opcoes.onSettled?.());
    fireEvent.click(screen.getByRole('button', { name: 'Recusar pedido' }));
    expect(motivo).toBeInTheDocument();
    expect(motivo).toHaveValue('Documento válido');

    mockRecusar.mockImplementationOnce((_input, opcoes) => opcoes.onSuccess?.());
    fireEvent.click(screen.getByRole('button', { name: 'Recusar pedido' }));
    expect(motivo).not.toBeInTheDocument();
  });

  it('não deixa decidir o próprio pedido', () => {
    listar([pedido({ acoes: ['EXCLUIR'], exclusaoPendente: { solicitadaEm: '2026-12-10T12:00:00.000Z', solicitadaPor: 'eu', motivo: 'Erro' } })]);

    render(<ExclusoesPendentesPageClient />);

    const linha = screen.getByRole('row', { name: /Contrato de locação/ });
    expect(within(linha).queryByRole('button')).not.toBeInTheDocument();
    expect(linha).toHaveTextContent('Seu pedido: outro usuário decide');
  });

  it('o pedido que a pessoa vê e não pode decidir aparece sem ações, e diz por quê', () => {
    listar([pedido({ acoes: ['BAIXAR'] })]);

    render(<ExclusoesPendentesPageClient />);

    const linha = screen.getByRole('row', { name: /Contrato de locação/ });
    expect(within(linha).queryByRole('button')).not.toBeInTheDocument();
    expect(linha).toHaveTextContent('Você não pode decidir este pedido.');
  });

  it('diz o erro no lugar da lista, com a busca ainda à mão', () => {
    (useExclusoesPendentes as jest.Mock).mockReturnValue({ data: undefined, isLoading: false, isError: true });

    render(<ExclusoesPendentesPageClient />);

    expect(screen.getByText('Erro ao carregar os pedidos de exclusão.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/^Buscar/)).toBeInTheDocument();
  });

  it('não lista nada sem a permissão de aprovar exclusão', () => {
    comPermissao(false);

    render(<ExclusoesPendentesPageClient />);

    expect(screen.queryByText('Contrato de locação')).not.toBeInTheDocument();
    expect(useExclusoesPendentes).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });
});
