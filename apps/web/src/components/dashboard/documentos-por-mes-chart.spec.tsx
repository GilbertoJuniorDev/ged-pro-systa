import { cloneElement, type ReactElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import { DocumentosPorMesChart } from './documentos-por-mes-chart';

// O ResponsiveContainer mede com ResizeObserver, que o jsdom não tem: tamanho fixo.
jest.mock('recharts', () => ({
  ...jest.requireActual('recharts'),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width?: number; height?: number }> }) =>
    cloneElement(children, { width: 400, height: 300 }),
}));

describe('Documentos criados por mês', () => {
  it('diz em texto o número de cada mês', () => {
    render(<DocumentosPorMesChart data={[{ mes: '2026-11', total: 0 }, { mes: '2026-12', total: 1340 }]} />);

    const itens = within(screen.getByRole('list', { name: 'Documentos criados por mês' })).getAllByRole('listitem');
    expect(itens.map((item) => item.textContent)).toEqual(['nov/26: 0', 'dez/26: 1.340']);
  });

  it('com todos os meses zerados, tem mensagem própria em vez de uma linha no zero', () => {
    const { container } = render(
      <DocumentosPorMesChart data={[{ mes: '2026-11', total: 0 }, { mes: '2026-12', total: 0 }]} />,
    );

    expect(screen.getByText('Nenhum documento criado nos últimos 2 meses.')).toBeInTheDocument();
    expect(container.querySelector('.recharts-surface')).toBeNull();
  });
});
