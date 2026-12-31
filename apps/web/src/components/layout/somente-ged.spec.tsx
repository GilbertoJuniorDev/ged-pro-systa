import { render, screen } from '@testing-library/react';
import { SomenteGed } from './somente-ged';

const mockUseModoUso = jest.fn();
jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => mockUseModoUso(),
}));

describe('SomenteGed', () => {
  it('mostra o conteúdo da página no modo GED', () => {
    mockUseModoUso.mockReturnValue({ isGed: true, isRed: false });

    render(
      <SomenteGed>
        <p>Fila de transferências</p>
      </SomenteGed>,
    );

    expect(screen.getByText('Fila de transferências')).toBeInTheDocument();
  });

  it('não monta a página e explica que ela só existe no GED no modo RED', () => {
    mockUseModoUso.mockReturnValue({ isGed: false, isRed: true });
    const Pagina = jest.fn(() => <p>Fila de transferências</p>);

    render(
      <SomenteGed>
        <Pagina />
      </SomenteGed>,
    );

    expect(Pagina).not.toHaveBeenCalled();
    expect(screen.getByRole('main')).toHaveTextContent('Disponível apenas no modo GED');
    expect(screen.getByRole('link', { name: 'Ir para o Acervo' })).toHaveAttribute(
      'href',
      '/documents',
    );
  });
});
