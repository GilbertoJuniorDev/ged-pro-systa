import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { UserDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { UserDetailClient } from './user-detail-client';

const mockRefresh = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn(), patch: jest.fn() } }));

const api = jest.mocked(apiClient);
const update = jest.fn();
const ANA: UserDto = {
  id: 'ana', name: 'Ana', email: 'ana@ged.local', role: 'ADMIN', isActive: true, createdAt: '2026-01-01T00:00:00Z', departamentoIds: [],
};

function abrirCredenciais(quemEntrou: string): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: quemEntrou, role: 'SUPER_ADMIN', accessToken: 't' } },
    update,
  });
  api.get.mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UserDetailClient user={ANA} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Credenciais' }));
}

beforeEach(() => jest.resetAllMocks());

it('should let the signed-in person change their own name, but not deactivate themselves', async () => {
  api.patch.mockResolvedValue({ ...ANA, name: 'Ana Souza' });
  abrirCredenciais('ana');

  expect(screen.getByRole('button', { name: 'Desativar' })).toBeDisabled();
  expect(screen.getByText('Você não pode desativar o próprio usuário.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana Souza' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith({ name: 'Ana Souza' }));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled()); // título da página e menu do nome
});

it('should keep deactivating somebody else available', () => {
  abrirCredenciais('outra-pessoa');
  expect(screen.getByRole('button', { name: 'Desativar' })).toBeEnabled();
});
