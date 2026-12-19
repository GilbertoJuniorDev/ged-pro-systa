import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { Combobox } from './combobox';
import { DatePicker } from './date-picker';
import { Dialog } from './dialog';

const onClose = jest.fn();
const onSubmit = jest.fn();

beforeEach(() => jest.clearAllMocks());

function renderDialog(props: { isDirty?: boolean; isPending?: boolean } = {}, children?: React.ReactNode) {
  return render(
    <Dialog
      title="Editar local"
      description="Muda o endereço de guarda."
      onClose={onClose}
      onSubmit={onSubmit}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      {...props}
    >
      {children ?? <input aria-label="Nome" />}
    </Dialog>,
  );
}

const janela = () => screen.getByRole('dialog', { name: 'Editar local' });
const aviso = () => screen.queryByRole('dialog', { name: 'Descartar alterações?' });

function tocarFora(): void {
  fireEvent.pointerDown(janela());
  fireEvent.pointerUp(janela());
  fireEvent.click(janela());
}

const FORMAS_DE_FECHAR: readonly (readonly [string, () => void])[] = [
  ['X', () => fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))],
  ['Cancelar', () => fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))],
  ['Esc', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
  ['toque fora', tocarFora],
  ['voltar do Android', () => fireEvent(janela(), new Event('cancel', { cancelable: true }))],
];

describe('Dialog', () => {
  it('should expose an accessible name and description', () => {
    renderDialog();
    expect(janela()).toHaveAccessibleDescription('Muda o endereço de guarda.');
  });

  it.each(FORMAS_DE_FECHAR)('should close by %s when nothing changed', (_nome, fechar) => {
    renderDialog();
    fechar();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(FORMAS_DE_FECHAR)('should not close by %s while submitting', (_nome, fechar) => {
    renderDialog({ isPending: true, isDirty: true });
    fechar();
    expect(onClose).not.toHaveBeenCalled();
    expect(aviso()).not.toBeInTheDocument();
  });

  it.each(FORMAS_DE_FECHAR)('should ask before discarding by %s when there are changes', (_nome, fechar) => {
    renderDialog({ isDirty: true });
    fechar();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fechar();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should close only the discard warning when Esc is pressed over it', () => {
    renderDialog({ isDirty: true });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(aviso()).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(aviso()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should warn before leaving the page only when there are changes', () => {
    const sair = () => fireEvent(window, new Event('beforeunload', { cancelable: true }));
    const { unmount } = renderDialog();
    expect(sair()).toBe(true);
    unmount();

    const comAlteracoes = renderDialog({ isDirty: true });
    expect(sair()).toBe(false);
    comAlteracoes.unmount();
    expect(sair()).toBe(true);
  });

  it('should stay open when the press starts inside and is released outside', () => {
    renderDialog();
    fireEvent.pointerDown(screen.getByLabelText('Nome'));
    fireEvent.pointerUp(janela());
    fireEvent.click(janela());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should stay open when the press starts outside and is released inside', () => {
    renderDialog();
    fireEvent.pointerDown(janela());
    fireEvent.pointerUp(screen.getByLabelText('Nome'));
    fireEvent.click(janela());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should ignore the cancel event of a file input inside it', () => {
    renderDialog({}, <input type="file" aria-label="Arquivo" />);
    fireEvent(screen.getByLabelText('Arquivo'), new Event('cancel', { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should submit once with the submit button and block it while pending', () => {
    const { unmount } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    unmount();

    renderDialog({ isPending: true });
    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Nome'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('should have no footer when there is nothing to submit', () => {
    render(<Dialog title="Detalhe" onClose={onClose}>Conteúdo</Dialog>);
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('should follow the dirty state of react-hook-form', () => {
    function FormDialog() {
      const { register, handleSubmit, formState } = useForm({ defaultValues: { nome: 'Sede' } });
      return (
        <Dialog
          title="Editar local"
          onClose={onClose}
          onSubmit={handleSubmit(onSubmit)}
          submitLabel="Salvar"
          pendingLabel="Salvando…"
          isDirty={formState.isDirty}
        >
          <input aria-label="Nome" {...register('nome')} />
        </Dialog>
      );
    }
    render(<FormDialog />);
    const nome = screen.getByLabelText('Nome');
    fireEvent.change(nome, { target: { value: 'Filial' } });
    tocarFora();
    expect(aviso()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));

    fireEvent.change(nome, { target: { value: 'Sede' } });
    tocarFora();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Dialog com camadas por cima', () => {
  function Campos() {
    const [classe, setClasse] = useState('');
    const [data, setData] = useState('');
    return (
      <>
        <Combobox
          value={classe}
          onValueChange={setClasse}
          options={[{ label: 'Contratos', value: '1' }]}
          placeholder="Classe"
        />
        <DatePicker value={data} onChange={setData} placeholder="Data" />
      </>
    );
  }

  const CAMADAS: readonly (readonly [string, string, () => HTMLElement | null])[] = [
    ['Combobox', 'Classe', () => screen.queryByRole('listbox')],
    ['DatePicker', 'Data', () => screen.queryByRole('button', { name: 'Anterior' })],
  ];

  it.each(CAMADAS)('should close only the %s on Esc and give the focus back to it', (_nome, rotulo, aberto) => {
    renderDialog({}, <Campos />);
    const gatilho = screen.getByRole('button', { name: rotulo });
    fireEvent.click(gatilho);
    expect(aberto()).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(aberto()).not.toBeInTheDocument();
    expect(gatilho).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(CAMADAS)('should close only the %s on an outside press', (_nome, rotulo, aberto) => {
    renderDialog({}, <Campos />);
    fireEvent.click(screen.getByRole('button', { name: rotulo }));

    fireEvent.pointerDown(janela());
    fireEvent.mouseDown(janela());
    fireEvent.pointerUp(janela());
    fireEvent.click(janela());

    expect(aberto()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Tab dentro da janela', () => {
  // O jsdom não tem layout: sem isto, todo elemento conta como invisível.
  beforeEach(() => {
    jest
      .spyOn(Element.prototype, 'getClientRects')
      .mockReturnValue([{}] as unknown as DOMRectList);
  });
  afterEach(() => jest.restoreAllMocks());

  const tab = (shiftKey = false) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey });

  it('should wrap at both ends and leave the middle to the browser, native select and file included', () => {
    renderDialog(
      {},
      <>
        <select aria-label="Tipo" />
        <input type="file" aria-label="Arquivo" />
      </>,
    );
    expect(screen.getByLabelText('Tipo')).toHaveFocus();
    for (const campo of ['Tipo', 'Arquivo']) {
      screen.getByLabelText(campo).focus();
      expect(tab(true)).toBe(true); // não interceptado
      expect(screen.getByLabelText(campo)).toHaveFocus();
    }

    screen.getByRole('button', { name: 'Salvar' }).focus();
    tab();
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus();
    tab(true);
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveFocus();
  });

  it('should keep the focus inside when everything is disabled by a pending submit', () => {
    renderDialog({ isPending: true }, <p>Só texto</p>);
    expect(tab()).toBe(false);
    expect(janela()).toContainElement(document.activeElement as HTMLElement);
  });
});

it('should return the focus to the field without scrolling the page', () => {
  render(<Combobox onValueChange={jest.fn()} options={[{ label: 'Contratos', value: '1' }]} placeholder="Classe" />);
  const gatilho = screen.getByRole('button', { name: 'Classe' });
  const focus = jest.spyOn(gatilho, 'focus');
  fireEvent.click(gatilho);
  fireEvent.click(screen.getByRole('option', { name: 'Contratos' }));

  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(gatilho).toHaveFocus();
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});
