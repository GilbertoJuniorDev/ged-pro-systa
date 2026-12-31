import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '../lib/api-client';
import { useAlterarPerfil } from './use-perfis';

jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { accessToken: 't' } } }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const patch = jest.spyOn(apiClient, 'patch');

/** Altera um perfil e diz o que ficou para reler. */
async function alterar(): Promise<unknown[]> {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const chaves = [['perfis'], ['perfis', 'concessao'], ['perfis', 'edicao'], ['users'], ['departments']];
  chaves.forEach((chave) => queryClient.setQueryData(chave, []));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAlterarPerfil(), { wrapper });
  await act(() => result.current.mutateAsync({ id: 'p1', mudancas: { nome: 'Novo' } }).catch(() => undefined));
  return chaves.filter((chave) => queryClient.getQueryState(chave)?.isInvalidated);
}

describe('gravar um perfil', () => {
  beforeEach(() => jest.clearAllMocks());

  it('should read again the perfis and the users, who show the nome of each one', async () => {
    patch.mockResolvedValueOnce({});

    await expect(alterar()).resolves.toEqual([['perfis'], ['perfis', 'concessao'], ['perfis', 'edicao'], ['users']]);
    expect(patch).toHaveBeenCalledWith('/perfis/p1', { nome: 'Novo' }, { token: 't' });
    expect(toast.success).toHaveBeenCalledWith('Perfil alterado.');
  });

  it('should say why it was refused, and read again what the screen showed', async () => {
    patch.mockRejectedValueOnce(new Error('Já existe um perfil com este nome'));

    await expect(alterar()).resolves.toEqual([['perfis'], ['perfis', 'concessao'], ['perfis', 'edicao']]);
    expect(toast.error).toHaveBeenCalledWith('Já existe um perfil com este nome');
    expect(toast.success).not.toHaveBeenCalled();
  });
});
