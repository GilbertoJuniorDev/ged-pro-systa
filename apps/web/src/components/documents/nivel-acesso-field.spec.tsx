import { render, screen, fireEvent } from '@testing-library/react';
import { NivelAcessoField } from './nivel-acesso-field';

describe('NivelAcessoField', () => {
  it('mostra o nível atual e o aviso de cascata', () => {
    render(<NivelAcessoField id="nivel" value="RESTRITO" onChange={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Nível de acesso' })).toHaveTextContent('Restrito');
    expect(
      screen.getByText(/Itens contidos menos restritos sobem junto; rebaixar não altera os itens contidos/),
    ).toBeInTheDocument();
  });

  it('informa o nível escolhido', () => {
    const onChange = jest.fn();
    render(<NivelAcessoField id="nivel" value="RESTRITO" onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Nível de acesso' }));
    fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

    expect(onChange).toHaveBeenCalledWith('SIGILOSO');
  });
});
