import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ListTable, type ListTableProps } from './list-table';

interface Item {
  readonly id: string;
  readonly nome: string;
  readonly fase: string;
}

const ITENS: readonly Item[] = [
  { id: 'a', nome: 'Contrato', fase: 'Corrente' },
  { id: 'b', nome: 'Ofício', fase: 'Permanente' },
];

function montar(props: Partial<ListTableProps<Item>> = {}) {
  return render(
    <ListTable
      label="Documentos"
      columns={[
        { header: 'Nome', cell: (i) => i.nome },
        { header: 'Fase', cell: (i) => i.fase },
      ]}
      rows={ITENS}
      rowKey={(i) => i.id}
      rowLabel={(i) => i.nome}
      empty={{ title: 'Nenhum documento.' }}
      {...props}
    />,
  );
}

const linha = (nome: string) => screen.getByRole('row', { name: new RegExp(nome) });

describe('ListTable', () => {
  it('should be one named table, with the field name beside each value for the cards', () => {
    montar();
    const tabela = screen.getByRole('table', { name: 'Documentos' });
    expect(within(tabela).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Nome', 'Fase']);
    expect(screen.getAllByText('Contrato')).toHaveLength(1); // cartão e linha são o mesmo elemento
    const [nome, fase] = within(linha('Contrato')).getAllByRole('cell');
    expect(nome).toHaveTextContent('NomeContrato');
    expect(fase).toHaveTextContent('FaseCorrente');
  });

  it('should skip a column given as false', () => {
    montar({ columns: [{ header: 'Nome', cell: (i) => i.nome }, false] });
    expect(screen.getAllByRole('columnheader')).toHaveLength(1);
  });

  it('should show loading while rows are undefined, then empty and error in the same table', () => {
    const { rerender } = montar({ rows: undefined });
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Nenhum documento.')).not.toBeInTheDocument();

    const base = { label: 'Documentos', columns: [], rowKey: () => '', rowLabel: () => '', empty: { title: 'Nenhum documento.', suggestions: ['Protocole o primeiro.'] } };
    rerender(<ListTable {...base} rows={[]} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(within(screen.getByRole('table')).getByText('Protocole o primeiro.')).toBeInTheDocument();

    rerender(<ListTable {...base} rows={undefined} error="Erro ao carregar." />);
    expect(within(screen.getByRole('table')).getByRole('alert')).toHaveTextContent('Erro ao carregar.');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('should open a row by click anywhere, moving focus to its button, but not by its other controls', () => {
    const onRowOpen = jest.fn();
    const onSelect = jest.fn();
    montar({ onRowOpen, actions: () => [{ label: 'Baixar', onSelect }] });

    fireEvent.click(within(linha('Ofício')).getByText('Permanente'));
    expect(onRowOpen).toHaveBeenCalledTimes(1);
    expect(onRowOpen).toHaveBeenCalledWith(ITENS[1]);
    expect(screen.getByRole('button', { name: 'Ofício' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Contrato' }));
    expect(onRowOpen).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Baixar: Contrato' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onRowOpen).toHaveBeenCalledTimes(2);
  });

  it('should link the first field to the detail and keep its note outside the link', () => {
    montar({
      columns: [{ header: 'Nome', cell: (i) => i.nome, note: () => <a href="/pedido">Exclusão pendente</a> }],
      rowHref: (i) => (i.id === 'a' ? `/documents/${i.id}` : undefined),
    });
    expect(screen.getByRole('link', { name: 'Contrato' })).toHaveAttribute('href', '/documents/a');
    expect(screen.queryByRole('link', { name: 'Ofício' })).not.toBeInTheDocument();
    expect(within(linha('Contrato')).getAllByRole('link')).toHaveLength(2);
  });

  it('should select rows and the whole page, keeping what was selected on other pages', () => {
    const onChange = jest.fn();
    const selecao = (selected: readonly string[]) => ({
      selection: { selected, onChange, allLabel: 'Selecionar todos desta página' },
    });
    const { unmount } = montar(selecao(['outra-pagina', 'a']));
    const todos = screen.getByRole('checkbox', { name: 'Selecionar todos desta página' });
    expect(todos).toBePartiallyChecked();
    expect(screen.getByRole('checkbox', { name: 'Selecionar Contrato' })).toBeChecked();

    fireEvent.click(todos);
    expect(onChange).toHaveBeenLastCalledWith(['outra-pagina', 'a', 'b']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Contrato' }));
    expect(onChange).toHaveBeenLastCalledWith(['outra-pagina']);
    unmount();

    montar(selecao(['outra-pagina', 'a', 'b']));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos desta página' }));
    expect(onChange).toHaveBeenLastCalledWith(['outra-pagina']);
  });

  it('should not select a row that has a reason not to be, and should say the reason in it', () => {
    const onChange = jest.fn();
    const motivo = 'Só quem protocolou pode classificar.';
    const selecao = (selected: readonly string[], bloqueados: readonly string[]) => ({
      selection: {
        selected,
        onChange,
        allLabel: 'Selecionar todos',
        disabledReason: (item: Item) => (bloqueados.includes(item.id) ? motivo : undefined),
      },
    });
    const { unmount } = montar(selecao([], ['b']));
    const caixa = screen.getByRole('checkbox', { name: 'Selecionar Ofício' });
    expect(caixa).toBeDisabled();
    expect(caixa).toHaveAccessibleDescription(motivo);
    expect(linha('Ofício')).toHaveTextContent(motivo);
    expect(linha('Contrato')).not.toHaveTextContent(motivo);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }));
    expect(onChange).toHaveBeenLastCalledWith(['a']);
    unmount();

    // Escolhida antes de ficar impedida: ainda dá para tirar.
    const { unmount: fechar } = montar(selecao(['b'], ['b']));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Ofício' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    fechar();

    montar(selecao([], ['a', 'b']));
    expect(screen.getByRole('checkbox', { name: 'Selecionar todos' })).toBeDisabled();
  });

  it('should let a row that links, selects and acts keep each control apart', () => {
    const onChange = jest.fn();
    const onSelect = jest.fn();
    const abertas: boolean[] = [];
    // Segura a navegação, que o jsdom não faz, e anota se o Ctrl chegou ao link da linha.
    const anotar = (event: MouseEvent): void => {
      if (!(event.target instanceof Element) || !event.target.closest('a')) return;
      event.preventDefault();
      if (event.target.closest('[data-row-opener]')) abertas.push(event.ctrlKey);
    };
    document.addEventListener('click', anotar, true);
    montar({
      columns: [
        { header: 'Nome', cell: (i) => i.nome, note: () => <a href="/pedido">Exclusão pendente</a> },
        { header: 'Fase', cell: (i) => i.fase },
      ],
      rowHref: (i) => `/documents/${i.id}`,
      selection: { selected: [], onChange, allLabel: 'Selecionar todos' },
      actions: () => [
        { label: 'Baixar', onSelect },
        { label: 'Excluir', tone: 'danger', onSelect },
      ],
    });
    const contrato = within(linha('Contrato'));

    fireEvent.click(contrato.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(['a']);
    fireEvent.click(contrato.getByRole('link', { name: 'Exclusão pendente' }));
    fireEvent.click(contrato.getByRole('button', { name: 'Ações de Contrato' }));
    fireEvent.click(contrato.getByRole('separator'));
    fireEvent.click(contrato.getByRole('menuitem', { name: 'Baixar' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(abertas).toEqual([]);

    fireEvent.click(contrato.getByText('Corrente'), { ctrlKey: true });
    fireEvent.click(contrato.getByText('Corrente'));
    expect(abertas).toEqual([true, false]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(contrato.getByRole('link', { name: 'Contrato' }).querySelector('a, button, input')).toBeNull();
    document.removeEventListener('click', anotar, true);
  });

  it('should not open the row while its text is being selected', () => {
    const onRowOpen = jest.fn();
    montar({ onRowOpen });
    window.getSelection()?.selectAllChildren(screen.getByText('Corrente'));
    fireEvent.click(screen.getByText('Corrente'));
    expect(onRowOpen).not.toHaveBeenCalled();

    window.getSelection()?.removeAllRanges();
    fireEvent.click(screen.getByText('Corrente'));
    expect(onRowOpen).toHaveBeenCalledTimes(1);
  });

  it('should mark only the highlighted rows, in the card and in the table', () => {
    montar({ isHighlighted: (i) => i.id === 'b' });
    const faixas = ['max-md:border-l-warning', 'md:[&>td:first-child]:inset-shadow-warning'];
    expect(linha('Ofício')).toHaveClass(...faixas);
    for (const faixa of faixas) expect(linha('Contrato')).not.toHaveClass(faixa);
  });
});

describe('ListTable — foco quando a linha some', () => {
  const menu = { actions: () => [{ label: 'Excluir', onSelect: jest.fn() }] };
  const tabela = (rows: readonly Item[] | undefined, extra?: ReactNode) => (
    <>
      <ListTable
        label="Documentos"
        columns={[{ header: 'Nome', cell: (i: Item) => i.nome }]}
        rows={rows}
        rowKey={(i) => i.id}
        rowLabel={(i) => i.nome}
        empty={{ title: 'Nenhum documento.' }}
        {...menu}
      />
      {extra}
    </>
  );
  const botao = (nome: string) => screen.getByRole('button', { name: `Excluir: ${nome}` });

  it('should move to the row that took its place', () => {
    const { rerender } = render(tabela(ITENS));
    botao('Contrato').focus();
    rerender(tabela(ITENS.slice(1)));
    expect(botao('Ofício')).toHaveFocus();
  });

  it('should wait for the new list when it reloads, and use the last row when it was the last', () => {
    const { rerender } = render(tabela(ITENS));
    botao('Ofício').focus();
    rerender(tabela(undefined));
    rerender(tabela(ITENS.slice(0, 1)));
    expect(botao('Contrato')).toHaveFocus();
  });

  it('should move to the table itself when no row is left', () => {
    const { rerender } = render(tabela(ITENS.slice(0, 1)));
    botao('Contrato').focus();
    rerender(tabela([]));
    expect(screen.getByRole('table')).toHaveFocus();
  });

  it('should leave the focus alone when it is already somewhere else', () => {
    const { rerender } = render(tabela(ITENS, <button type="button">Fora</button>));
    botao('Contrato').focus();
    screen.getByRole('button', { name: 'Fora' }).focus();
    rerender(tabela(ITENS.slice(1), <button type="button">Fora</button>));
    expect(screen.getByRole('button', { name: 'Fora' })).toHaveFocus();
  });
});
