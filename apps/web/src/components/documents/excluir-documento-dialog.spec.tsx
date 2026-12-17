import { render, screen, fireEvent } from '@testing-library/react';
import { useDeleteDocument } from '@/hooks/use-documents';
import { ExcluirDocumentoDialog } from './excluir-documento-dialog';

jest.mock('@/hooks/use-documents', () => ({
  useDeleteDocument: jest.fn(),
}));

const mockMutate = jest.fn();

beforeEach(() => {
  mockMutate.mockReset();
  (useDeleteDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: false });
});

describe('ExcluirDocumentoDialog', () => {
  it('avisa que o documento vai para a Lixeira por 30 dias', () => {
    render(<ExcluirDocumentoDialog documento={{ id: 'doc-1', nome: 'Contrato' }} onClose={jest.fn()} />);

    expect(screen.getByText(/Lixeira/)).toBeInTheDocument();
    expect(screen.getByText(/30 dias/)).toBeInTheDocument();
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
});
