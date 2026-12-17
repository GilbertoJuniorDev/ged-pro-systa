import { fireEvent, render, screen } from '@testing-library/react';
import { ModoUsoSection } from './modo-uso-section';

const mockUseModoUso = jest.fn();
const mockHasPermission = jest.fn();
const mockMutate = jest.fn();

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => mockUseModoUso(),
  useTrocarModoUso: () => ({ mutate: mockMutate, isPending: false }),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ hasPermission: mockHasPermission }),
}));

function emModo(modoUso: 'RED' | 'GED'): void {
  mockUseModoUso.mockReturnValue({ modoUso, isRed: modoUso === 'RED', isGed: modoUso === 'GED' });
}

describe('ModoUsoSection', () => {
  beforeEach(() => {
    mockUseModoUso.mockReset();
    mockHasPermission.mockReset().mockReturnValue(true);
    mockMutate.mockReset();
  });

  it('mostra o modo atual', () => {
    emModo('RED');

    render(<ModoUsoSection />);

    expect(screen.getByText('Modo RED')).toBeInTheDocument();
  });

  it('no RED oferece trocar para GED e só troca depois de confirmar o aviso', () => {
    emModo('RED');

    render(<ModoUsoSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Trocar para GED' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Classificar documentos');
    expect(mockMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar troca para GED' }));

    expect(mockMutate).toHaveBeenCalledWith('GED', expect.anything());
  });

  it('cancelar o aviso não troca o modo', () => {
    emModo('RED');

    render(<ModoUsoSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Trocar para GED' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('no RED sem a permissão de trocar modo não oferece a troca', () => {
    emModo('RED');
    mockHasPermission.mockReturnValue(false);

    render(<ModoUsoSection />);

    expect(mockHasPermission).toHaveBeenCalledWith('MODO_USO_CHANGE');
    expect(screen.queryByRole('button', { name: 'Trocar para GED' })).not.toBeInTheDocument();
  });

  it('no GED não oferece voltar para RED', () => {
    emModo('GED');

    render(<ModoUsoSection />);

    expect(screen.getByText('Modo GED')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /RED/ })).not.toBeInTheDocument();
  });
});
