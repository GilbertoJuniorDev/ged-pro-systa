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
});
