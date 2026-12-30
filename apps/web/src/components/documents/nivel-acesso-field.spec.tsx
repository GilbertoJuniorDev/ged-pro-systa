import { render, screen, fireEvent } from '@testing-library/react';
import { NivelAcessoField } from './nivel-acesso-field';

describe('NivelAcessoField', () => {
  it('mostra o nível atual e o aviso de cascata', () => {
    render(<NivelAcessoField id="nivel" value="RESTRITO" onChange={jest.fn()} podeMudar />);

    expect(screen.getByRole('button', { name: 'Nível de acesso' })).toHaveTextContent('Restrito');
    expect(
      screen.getByText(/Itens contidos menos restritos sobem junto; rebaixar não altera os itens contidos/),
    ).toBeInTheDocument();
  });

  it.each([true, false])('should say who sees the name of the item, even Sigiloso (pode mudar: %s)', (podeMudar) => {
    render(<NivelAcessoField id="nivel" value="SIGILOSO" onChange={jest.fn()} podeMudar={podeMudar} />);

    expect(
      screen.getByText(/O nome aparece para todo o departamento e na Auditoria, mesmo que o item seja Sigiloso\./),
    ).toBeInTheDocument();
  });

  it('informa o nível escolhido', () => {
    const onChange = jest.fn();
    render(<NivelAcessoField id="nivel" value="RESTRITO" onChange={onChange} podeMudar />);

    fireEvent.click(screen.getByRole('button', { name: 'Nível de acesso' }));
    fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

    expect(onChange).toHaveBeenCalledWith('SIGILOSO');
  });

  it('should only show the level to who cannot change it', () => {
    render(<NivelAcessoField id="nivel" value="SIGILOSO" onChange={jest.fn()} podeMudar={false} />);

    expect(screen.getByText('Sigiloso')).toBeInTheDocument();
    expect(screen.getByText(/Só quem gerencia o nível de acesso/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
