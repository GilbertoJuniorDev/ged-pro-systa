import { render, screen } from '@testing-library/react';
import { ExclusaoPendenteBadge } from './exclusao-pendente-badge';

describe('ExclusaoPendenteBadge', () => {
  it('mostra o selo "Exclusão pendente" com o motivo do pedido', () => {
    render(
      <ExclusaoPendenteBadge
        document={{
          exclusaoPendente: {
            solicitadaEm: '2026-12-10T12:00:00.000Z',
            solicitadaPor: 'user-1',
            motivo: 'Protocolado por erro',
          },
        }}
      />,
    );

    const selo = screen.getByText('Exclusão pendente');
    expect(selo).toBeInTheDocument();
    expect(selo).toHaveAttribute('title', expect.stringContaining('Protocolado por erro'));
  });

  it('não mostra nada sem pedido pendente', () => {
    const { container } = render(<ExclusaoPendenteBadge document={{ exclusaoPendente: null }} />);

    expect(container).toBeEmptyDOMElement();
  });
});
