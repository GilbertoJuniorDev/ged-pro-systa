import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { apiClient } from '@/lib/api-client';
import { useTrocarModoUso } from './use-modo-uso';

const mockUpdate = jest.fn();
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { accessToken: 't' } }, update: mockUpdate }),
}));
jest.mock('@/lib/api-client', () => ({ apiClient: { patch: jest.fn() } }));

it('should refresh the session profile after the switch, not only read it again', async () => {
  jest.mocked(apiClient.patch).mockResolvedValue({ modoUso: 'GED' });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useTrocarModoUso(), { wrapper });

  act(() => result.current.mutate('GED'));

  // Sem dados, o next-auth só relê o cookie, com o modo antigo por até um minuto.
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({}));
});
