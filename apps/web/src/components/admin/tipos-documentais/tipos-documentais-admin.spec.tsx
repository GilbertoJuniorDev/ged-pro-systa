import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TiposDocumentaisAdmin } from './tipos-documentais-admin';
import {
  useCreateTipoDocumental,
  useDeleteTipoDocumental,
  useTiposDocumentais,
  useUpdateTipoDocumental,
} from '../../../hooks/use-tipos-documentais';

jest.mock('../../../hooks/use-tipos-documentais', () => ({
  useTiposDocumentais: jest.fn(),
  useCreateTipoDocumental: jest.fn(),
  useUpdateTipoDocumental: jest.fn(),
  useDeleteTipoDocumental: jest.fn(),
}));

function tipo(id: string, nome: string, isActive = true, descricao: string | null = null) {
  return {
    id,
    nome,
    descricao,
    isActive,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();

function setup(tipos = [tipo('tipo-1', 'Contrato', true, 'Contratos com fornecedores'), tipo('tipo-2', 'Memorando', false)]) {
  (useTiposDocumentais as jest.Mock).mockReturnValue({ data: tipos, isLoading: false, isError: false });
  (useCreateTipoDocumental as jest.Mock).mockReturnValue({ mutate: mockCreate, isPending: false });
  (useUpdateTipoDocumental as jest.Mock).mockReturnValue({ mutate: mockUpdate, isPending: false });
  (useDeleteTipoDocumental as jest.Mock).mockReturnValue({ mutate: mockDelete, isPending: false });
}

function linha(nome: string): HTMLElement {
  const row = screen.getByText(nome).closest('tr');
  if (!row) throw new Error(`linha de ${nome} não encontrada`);
  return row;
}

describe('TiposDocumentaisAdmin', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('lista os Tipos documentais com descrição e status', () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    expect(within(linha('Contrato')).getByText('Contratos com fornecedores')).toBeInTheDocument();
    expect(within(linha('Contrato')).getByText('Ativo')).toBeInTheDocument();
    expect(within(linha('Memorando')).getByText('Inativo')).toBeInTheDocument();
  });

  it('mostra estado vazio sem Tipos documentais', () => {
    setup([]);
    render(<TiposDocumentaisAdmin />);

    expect(screen.getByText('Nenhum Tipo documental cadastrado.')).toBeInTheDocument();
  });

  it('cadastra um Tipo documental', async () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    fireEvent.click(screen.getByRole('button', { name: 'Novo Tipo documental' }));
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Ofício' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0]?.[0]).toEqual({ nome: 'Ofício', descricao: null });
  });

  it('exige o nome com ao menos 2 caracteres', async () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    fireEvent.click(screen.getByRole('button', { name: 'Novo Tipo documental' }));
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'O' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Mínimo 2 caracteres')).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('edita nome e descrição', async () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    fireEvent.click(within(linha('Contrato')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Contrato administrativo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]?.[0]).toEqual({
      id: 'tipo-1',
      payload: { nome: 'Contrato administrativo', descricao: 'Contratos com fornecedores' },
    });
  });

  it('desativa e reativa um Tipo documental', () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    fireEvent.click(within(linha('Contrato')).getByRole('button', { name: 'Desativar' }));
    fireEvent.click(within(linha('Memorando')).getByRole('button', { name: 'Ativar' }));

    expect(mockUpdate.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      { id: 'tipo-1', payload: { isActive: false } },
      { id: 'tipo-2', payload: { isActive: true } },
    ]);
  });

  it('exclui após confirmar', () => {
    setup();
    render(<TiposDocumentaisAdmin />);

    fireEvent.click(within(linha('Memorando')).getByRole('button', { name: 'Excluir' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));

    expect(mockDelete).toHaveBeenCalledWith('tipo-2', expect.anything());
  });
});
