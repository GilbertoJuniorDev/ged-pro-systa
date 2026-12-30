import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ActionMenu, type MenuAction } from './action-menu';
import { ConfirmDialog } from './confirm-dialog';

const editar = jest.fn();
const excluir = jest.fn();

const ACOES: readonly MenuAction[] = [
  { label: 'Excluir', tone: 'danger', onSelect: excluir },
  { label: 'Ver detalhes', href: '/itens/1' },
  { label: 'Editar', onSelect: editar },
];

const gatilho = () => screen.getByRole('button', { name: 'Ações de Contrato' });
const item = (name: string) => screen.getByRole('menuitem', { name });
const tecla = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });

function abrir(actions: readonly (MenuAction | false)[] = ACOES): void {
  render(<ActionMenu target="Contrato" actions={actions} />);
  fireEvent.click(gatilho());
}

beforeEach(() => jest.clearAllMocks());

describe('ActionMenu', () => {
  it('should keep the actions hidden until the button opens the menu', () => {
    render(<ActionMenu target="Contrato" actions={ACOES} />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(gatilho()).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(gatilho());
    expect(screen.getByRole('menu', { name: 'Ações de Contrato' })).toBeInTheDocument();
    expect(gatilho()).toHaveAttribute('aria-expanded', 'true');
  });

  it('should keep a single action inside the menu when asked to', () => {
    render(<ActionMenu alwaysMenu target="Contrato" actions={[{ label: 'Excluir', tone: 'danger', onSelect: excluir }]} />);
    expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument();
    fireEvent.click(gatilho());
    fireEvent.click(item('Excluir'));
    expect(excluir).toHaveBeenCalledTimes(1);
  });

  it('should put destructive actions last, after a separator', () => {
    abrir();
    const nomes = [...screen.getByRole('menu').querySelectorAll('[role]')].map((el) =>
      el.getAttribute('role') === 'separator' ? '—' : el.textContent,
    );
    expect(nomes).toEqual(['Ver detalhes', 'Editar', '—', 'Excluir']);
    expect(item('Ver detalhes')).toHaveAttribute('href', '/itens/1');
  });

  it('should walk the items with arrows, Home and End, and close with Esc and Tab', () => {
    abrir();
    expect(item('Ver detalhes')).toHaveFocus();
    tecla('ArrowUp');
    expect(item('Excluir')).toHaveFocus();
    tecla('ArrowDown');
    expect(item('Ver detalhes')).toHaveFocus();
    tecla('End');
    expect(item('Excluir')).toHaveFocus();
    tecla('Home');
    expect(item('Ver detalhes')).toHaveFocus();

    tecla('Escape');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(gatilho()).toHaveFocus();

    tecla('ArrowDown');
    expect(item('Ver detalhes')).toHaveFocus();
    tecla('Tab');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(gatilho()).toHaveFocus();
  });

  it('should return focus to its button after the dialog opened by an action closes', async () => {
    function Tela() {
      const [aberta, setAberta] = useState(false);
      return (
        <>
          <ActionMenu target="Contrato" actions={[...ACOES, { label: 'Remover', onSelect: () => setAberta(true) }]} />
          {aberta && (
            <ConfirmDialog title="Remover?" description="…" confirmLabel="Remover" pendingLabel="…" isPending={false} onConfirm={jest.fn()} onCancel={() => setAberta(false)} />
          )}
        </>
      );
    }
    render(<Tela />);
    fireEvent.click(gatilho());
    fireEvent.click(item('Remover'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await Promise.resolve();
    expect(gatilho()).toHaveFocus();
  });

  it('should explain a disabled action, keep it reachable and not run it', () => {
    abrir([
      { label: 'Editar', onSelect: editar },
      { label: 'Remover', tone: 'danger', onSelect: excluir, disabledReason: 'Este Arquivo tem Dossiês.' },
    ]);
    tecla('End');
    expect(item('Remover')).toHaveFocus();
    expect(item('Remover')).toHaveAttribute('aria-disabled', 'true');
    expect(item('Remover')).toHaveAccessibleDescription('Este Arquivo tem Dossiês.');
    expect(screen.getByText('Este Arquivo tem Dossiês.')).toBeInTheDocument();

    fireEvent.click(item('Remover'));
    expect(excluir).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('should show a single action as a button of its own, unless it is disabled', () => {
    const { rerender } = render(
      <ActionMenu target="Contrato" actions={[false, { label: 'Editar', onSelect: editar }]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Editar: Contrato' }));
    expect(editar).toHaveBeenCalledTimes(1);

    rerender(<ActionMenu target="Contrato" actions={[{ label: 'Editar', onSelect: editar, disabledReason: 'Encerrado.' }]} />);
    fireEvent.click(gatilho());
    expect(item('Editar')).toHaveAccessibleDescription('Encerrado.');
  });

  it('should render nothing without actions', () => {
    const { container } = render(<ActionMenu target="Contrato" actions={[false]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

it('o que aparece num item desabilitado cabe no nome dele, e o motivo fica na descrição', () => {
  render(<ActionMenu target="Ana" alwaysMenu actions={[{ label: 'Excluir', disabledReason: 'É você.', onSelect: jest.fn() }]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));

  const item = screen.getByRole('menuitem', { name: 'Excluir' });
  expect(item).toHaveAccessibleDescription('É você.');
  // O texto visível dentro do botão é o nome dele: o motivo fica ao lado, não dentro.
  expect(item).toHaveTextContent(/^Excluir$/);
  expect(screen.getByText('É você.')).toBeVisible();
});
