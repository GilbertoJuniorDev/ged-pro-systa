import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { useArquivosIndicadores } from './use-arquivos';
import { useDocumentosIndicadores } from './use-documents';
import { useDossiesIndicadores } from './use-dossies';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn() },
}));

const get = jest.mocked(apiClient.get);

interface Filtros {
  readonly departamentoId: string | undefined;
  readonly search?: string;
}
const DO_FINANCEIRO: Filtros = { departamentoId: 'fin' };

describe.each([
  ['Documentos', useDocumentosIndicadores],
  ['Dossiês', useDossiesIndicadores],
  ['Arquivos', useArquivosIndicadores],
] as const)('os totais de %s', (_nome, useIndicadores) => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useSession as jest.Mock).mockReturnValue({ data: { user: { accessToken: 't' } }, status: 'authenticated' });
  });

  async function abertos() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    get.mockResolvedValueOnce({ total: 7 });
    const tela = renderHook(
      (filtros: Filtros) => useIndicadores(filtros),
      { wrapper, initialProps: DO_FINANCEIRO },
    );
    await waitFor(() => expect(tela.result.current.data).toEqual({ total: 7 }));
    // Os próximos não chegam: fica à vista o que a tela mostra enquanto espera.
    get.mockReturnValue(new Promise(() => undefined));
    return tela;
  }

  it('should keep the previous ones while another filter of the same departamento loads', async () => {
    const { result, rerender } = await abertos();
    rerender({ ...DO_FINANCEIRO, search: 'nota' });
    expect(result.current.data).toEqual({ total: 7 });
    expect(result.current.isPlaceholderData).toBe(true);
  });

  it.each(['rh', undefined])('should never show the ones of another departamento (%s)', async (departamentoId) => {
    const { result, rerender } = await abertos();
    rerender({ departamentoId });
    expect(result.current.data).toBeUndefined();
  });
});
