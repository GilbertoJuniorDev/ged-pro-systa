import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import type { SubscriptionDto } from '@/types';
import { SubscriptionAdminPageClient } from './subscription-admin-page-client';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
  ApiError: class ApiError extends Error {},
}));

const api = jest.mocked(apiClient);
const ASSINATURA: SubscriptionDto = {
  id: 's1',
  status: 'ACTIVE',
  planName: 'Pro',
  valor: '100.00',
  startDate: '2026-01-01',
  endDate: null,
  nextBillingDate: '2026-07-10',
  lastPaymentDate: null,
  notes: null,
  armazenamentoContratado: 50,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

async function abrir(assinatura: SubscriptionDto | null): Promise<void> {
  api.get.mockImplementation(async (caminho: string) => (caminho === '/subscription' ? assinatura : []));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SubscriptionAdminPageClient />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const esc = () => fireEvent.keyDown(document.body, { key: 'Escape' });
const aviso = () => screen.queryByRole('dialog', { name: 'Descartar alterações?' });

beforeEach(() => {
  // 22:30 de 15/06 em São Paulo: em UTC já é dia 16.
  jest.useFakeTimers({ now: new Date('2026-06-16T01:30:00Z'), advanceTimers: true });
  jest.resetAllMocks();
  jest.mocked(useSession).mockReturnValue({
    data: { user: { id: 'admin', role: 'SUPER_ADMIN', accessToken: 'token' } },
  } as never);
});

afterEach(() => jest.useRealTimers());

it('should start a new subscription on the São Paulo date at 22:30', async () => {
  api.put.mockResolvedValue(ASSINATURA);
  await abrir(null);
  clicar('Criar assinatura');
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith(
      '/subscription',
      expect.objectContaining({ startDate: '2026-06-15' }),
      expect.anything(),
    ),
  );
});

it('should register the payment on the São Paulo date at 22:30 and stay open when it fails', async () => {
  api.post.mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce({});
  await abrir(ASSINATURA);
  clicar('Registrar pagamento');
  const janela = screen.getByRole('dialog', { name: 'Registrar Pagamento' });

  clicar('Registrar');
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  expect(api.post.mock.calls[0]?.[1]).toEqual({ paidAt: '2026-06-15', nextBillingDate: '2026-07-10' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar' })).toBeEnabled());
  expect(janela).toBeInTheDocument();

  clicar('Registrar');
  await waitFor(() => expect(janela).not.toBeInTheDocument());
});

it('should ask before discarding a payment only when a date changed', async () => {
  await abrir(ASSINATURA);
  clicar('Registrar pagamento');
  esc();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  clicar('Registrar pagamento');
  fireEvent.click(screen.getByLabelText(/^Data do pagamento/));
  clicar('20'); // 10 apareceria duas vezes: a grade mostra o início de julho
  esc();
  expect(aviso()).toBeInTheDocument();
  clicar('Continuar editando');

  fireEvent.click(screen.getByLabelText(/^Data do pagamento/));
  clicar('15');
  esc();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('should cancel the subscription only after confirming', async () => {
  api.post.mockResolvedValue({});
  await abrir(ASSINATURA);
  const janela = () => screen.getByRole('dialog', { name: 'Cancelar assinatura?' });

  clicar('Cancelar');
  expect(janela()).toHaveAccessibleDescription('Confirma o cancelamento da assinatura?');
  fireEvent.click(within(janela()).getByRole('button', { name: 'Voltar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();

  clicar('Cancelar');
  fireEvent.click(within(janela()).getByRole('button', { name: 'Cancelar assinatura' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.post).toHaveBeenCalledWith('/subscription/cancel', undefined, expect.anything());
});
