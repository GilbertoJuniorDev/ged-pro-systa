import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { TransferenciasPageClient } from './transferencias-page-client';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/components/documents/transferencia-list', () => ({
  TransferenciaList: () => <p>Lista de Transferências</p>,
}));

const noModo = (modoUso: string) =>
  jest.mocked(useSession).mockReturnValue({
    data: { user: { modoUso } },
    status: 'authenticated',
  } as unknown as ReturnType<typeof useSession>);

describe('TransferenciasPageClient', () => {
  it('no RED, onde não há Fase, não mostra a lista', () => {
    noModo('RED');
    render(<TransferenciasPageClient />);

    expect(screen.getByText('Transferências existem apenas no modo GED.')).toBeInTheDocument();
    expect(screen.queryByText('Lista de Transferências')).not.toBeInTheDocument();
  });

  it('no GED, mostra a lista', () => {
    noModo('GED');
    render(<TransferenciasPageClient />);

    expect(screen.getByText('Lista de Transferências')).toBeInTheDocument();
  });
});
