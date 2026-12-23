import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { TransferenciaList } from './transferencia-list';

const replace = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/documents/transferencias',
  useSearchParams: jest.fn(),
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));

const get = jest.mocked(apiClient.get);
const doc = (nome: string, aptoTransferencia: boolean) => ({
  id: nome,
  nome,
  aptoTransferencia,
  temporalidadeId: 't1',
  departamentoId: 'dept-fin',
  classe: null,
  dossie: null,
});

function abrir(search: string) {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(search));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TransferenciaList />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue({
    data: {
      user: {
        role: 'VIEWER',
        accessToken: 't',
        departamentos: [{ id: 'dept-fin', nome: 'Financeiro' }],
        selectedDepartmentId: 'dept-fin',
      },
    },
    status: 'authenticated',
  });
  // 24 aptos ao todo, um deles nesta página.
  get.mockImplementation((path) => {
    const query = new URL(path, 'http://ged.local').searchParams;
    if (!path.startsWith('/documents?')) return Promise.resolve([]);
    const soAptos = query.get('aptoTransferencia') === 'true';
    return Promise.resolve({
      data: soAptos ? [doc('Nota 1', true)] : [doc('Nota 1', true), doc('Nota 2', false)],
      total: soAptos ? 24 : 60,
      page: Number(query.get('page') ?? 1),
      limit: 20,
    });
  });
});

const cartaoDosAptos = () => screen.getByText('Aptos para transferência').parentElement as HTMLElement;

describe('TransferenciaList — aptos para transferência', () => {
  it('aberta pelo atalho do Dashboard, lista só os aptos, com o total deles', async () => {
    abrir('aptos=1');

    expect(await screen.findByText('24 documentos · Página 1 de 2')).toBeInTheDocument();
    expect(screen.queryByText('Nota 2')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
    await waitFor(() => expect(within(cartaoDosAptos()).getByText('24')).toBeInTheDocument());
  });

  it('sem o filtro, conta os aptos da lista inteira, e não os da página', async () => {
    abrir('');

    expect(await screen.findByText('60 documentos · Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await waitFor(() => expect(within(cartaoDosAptos()).getByText('24')).toBeInTheDocument());
  });

  it('guarda o filtro no endereço', async () => {
    abrir('');
    await screen.findByText('Nota 2');

    fireEvent.click(screen.getByRole('checkbox'));

    expect(replace).toHaveBeenCalledWith('/documents/transferencias?aptos=1', { scroll: false });
  });
});
