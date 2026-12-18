import { fireEvent, render, screen } from '@testing-library/react';
import { Checkbox } from './checkbox';

describe('Checkbox', () => {
  it('alterna ao clicar, sem precisar de <label> em volta', () => {
    const onChange = jest.fn();
    render(<Checkbox aria-label="Selecionar" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  // jsdom não faz layout: um input `sr-only` (1px, ao lado do quadrado visual) passa em qualquer
  // teste de clique por role, mas o usuário não consegue clicar nele. Guarda o contrato de que o
  // input real cobre a área do quadrado (regressão: lista da fila Classificar documentos).
  it('mantém o input real cobrindo o quadrado visual (não sr-only)', () => {
    render(<Checkbox aria-label="Selecionar" checked={false} onChange={jest.fn()} />);
    const input = screen.getByRole('checkbox', { name: 'Selecionar' });
    expect(input).not.toHaveClass('sr-only');
    expect(input).toHaveClass('absolute', 'inset-0', 'h-full', 'w-full');
  });
});
