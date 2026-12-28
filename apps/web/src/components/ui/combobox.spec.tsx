import { fireEvent, render, screen } from '@testing-library/react';
import { Combobox } from './combobox';

const OPCOES = [
  { value: 'a', label: 'Arquivo geral' },
  { value: 'b', label: 'Bens móveis' },
  { value: 'c', label: 'Contratos' },
];

beforeAll(() => {
  Element.prototype.scrollIntoView ??= jest.fn(); // o jsdom não tem
});

function montar(value = '') {
  const onValueChange = jest.fn();
  render(
    <>
      <label htmlFor="classe">Classe</label>
      <Combobox id="classe" value={value} onValueChange={onValueChange} options={OPCOES} placeholder="Escolha a Classe" />
    </>,
  );
  return { onValueChange, botao: screen.getByRole('button', { name: 'Classe' }) };
}

it('should tell its field, its value and whether it is open', () => {
  const { botao } = montar('b');
  expect(botao).toHaveAccessibleDescription('Bens móveis');
  expect(botao).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(botao);
  expect(botao).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('listbox')).toBeInTheDocument();
});

it('should point the assistive technology to the option the arrows are on, and choose it with Enter', () => {
  const { onValueChange, botao } = montar();
  fireEvent.click(botao);
  const busca = screen.getByRole('textbox', { name: 'Buscar…' });
  const apontada = () => document.getElementById(busca.getAttribute('aria-activedescendant') ?? '')?.textContent;

  expect(apontada()).toBe('Arquivo geral');
  fireEvent.keyDown(busca, { key: 'ArrowDown' });
  expect(apontada()).toBe('Bens móveis');
  fireEvent.change(busca, { target: { value: 'contr' } });
  expect(apontada()).toBe('Contratos');
  fireEvent.keyDown(busca, { key: 'Enter' });

  expect(onValueChange).toHaveBeenCalledWith('c');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(botao).toHaveFocus();
});

it('should point to nothing when the search finds nothing', () => {
  const { onValueChange, botao } = montar();
  fireEvent.click(botao);
  const busca = screen.getByRole('textbox', { name: 'Buscar…' });
  fireEvent.change(busca, { target: { value: 'zzz' } });

  expect(busca).not.toHaveAttribute('aria-activedescendant');
  fireEvent.keyDown(busca, { key: 'Enter' });
  expect(onValueChange).not.toHaveBeenCalled();
});

it('should show why an option is not available, and never choose it', () => {
  const onValueChange = jest.fn();
  render(
    <Combobox
      value=""
      onValueChange={onValueChange}
      options={[{ value: 'a', label: 'Gestor', disabledReason: 'Você não tem "Excluir".' }, { value: 'b', label: 'Consulta' }]}
    />,
  );
  fireEvent.click(screen.getByRole('button'));

  const gestor = screen.getByRole('option', { name: /Gestor/ });
  expect(gestor).toHaveAttribute('aria-disabled', 'true');
  expect(gestor).toHaveTextContent('Você não tem "Excluir".');
  expect(screen.getByRole('option', { name: 'Consulta' })).not.toHaveAttribute('aria-disabled');

  fireEvent.click(gestor);
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Buscar…' }), { key: 'Enter' });
  expect(onValueChange).not.toHaveBeenCalled();
  expect(screen.getByRole('listbox')).toBeInTheDocument();
});
