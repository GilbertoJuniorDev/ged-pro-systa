import { render, screen, fireEvent } from '@testing-library/react';
import { useDeleteDocument } from '@/hooks/use-documents';
import { useSolicitarExclusao } from '@/hooks/use-exclusao-pendente';
import { useModoUso } from '@/hooks/use-modo-uso';
import { ExcluirDocumentoDialog } from './excluir-documento-dialog';

jest.mock('@/hooks/use-documents', () => ({
  useDeleteDocument: jest.fn(),
}));

jest.mock('@/hooks/use-exclusao-pendente', () => ({
  useSolicitarExclusao: jest.fn(),
}));

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: jest.fn(),
}));

const mockMutate = jest.fn();
const mockSolicitar = jest.fn();

function noModo(modo: 'RED' | 'GED'): void {
  (useModoUso as jest.Mock).mockReturnValue({ isGed: modo === 'GED', isRed: modo === 'RED' });
}

beforeEach(() => {
  mockMutate.mockReset();
  mockSolicitar.mockReset();
  noModo('RED');
  (useDeleteDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: false });
  (useSolicitarExclusao as jest.Mock).mockReturnValue({ mutate: mockSolicitar, isPending: false });
});

describe('ExcluirDocumentoDialog', () => {
  it('avisa que o documento vai para a Lixeira por 30 dias', () => {
    render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={jest.fn()} />);

    expect(screen.getByText(/Lixeira/)).toBeInTheDocument();
    expect(screen.getByText(/30 dias/)).toBeInTheDocument();
    expect(screen.getByText(/apagados de vez/)).toBeInTheDocument();
  });

  it('mantém a janela e o motivo quando a exclusão falha, e fecha quando dá certo', () => {
    const onClose = jest.fn();
    const onExcluido = jest.fn();
    render(
      <ExcluirDocumentoDialog
        documento={{ id: 'doc-1', nome: 'Contrato' }}
        onClose={onClose}
        onExcluido={onExcluido}
      />,
    );
    const motivo = screen.getByLabelText('Motivo da exclusão');
    fireEvent.change(motivo, { target: { value: 'Duplicado' } });

    mockMutate.mockImplementationOnce((_input, opcoes) => opcoes.onSettled?.());
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(motivo).toHaveValue('Duplicado');

    mockMutate.mockImplementationOnce((_input, opcoes) => opcoes.onSuccess?.());
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(onExcluido).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('pergunta antes de descartar o motivo digitado', () => {
    const onClose = jest.fn();
    render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Motivo da exclusão'), { target: { value: 'Dup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByRole('dialog', { name: 'Descartar alterações?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('exige o motivo antes de excluir', () => {
    render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={jest.fn()} />);

    const excluir = screen.getByRole('button', { name: 'Excluir' });
    expect(excluir).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Motivo da exclusão'), { target: { value: '   ' } });
    expect(excluir).toBeDisabled();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('envia o motivo informado', () => {
    render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={jest.fn()} />);

    fireEvent.change(screen.getByLabelText('Motivo da exclusão'), {
      target: { value: ' Protocolado em duplicidade ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));

    expect(mockMutate).toHaveBeenCalledWith(
      { id: 'doc-1', motivo: 'Protocolado em duplicidade' },
      expect.anything(),
    );
  });

  describe('no modo GED', () => {
    it('pede a exclusão, com motivo, em vez de excluir direto', () => {
      noModo('GED');
      render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={jest.fn()} />);

      expect(screen.getByText(/outro usuário/)).toBeInTheDocument();
      expect(screen.getByText(/protocolado por erro/)).toBeInTheDocument();
      expect(screen.getByText(/30 dias/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Motivo da exclusão'), {
        target: { value: 'Protocolado por erro' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Pedir exclusão' }));

      expect(mockSolicitar).toHaveBeenCalledWith(
        { id: 'doc-1', motivo: 'Protocolado por erro' },
        expect.anything(),
      );
      expect(mockMutate).not.toHaveBeenCalled();
    });
  });
});
