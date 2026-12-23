import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { PortalPageClient } from './portal-page-client';

jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn() },
}));

const CONTRATOS = { id: 'c1', codigo: '01.01', nome: 'Contratos' };
const api = jest.mocked(apiClient);

function abrir(modoUso: 'RED' | 'GED' | Error, classes: readonly unknown[]) {
  api.get.mockImplementation(async (path: string) => {
    if (path === '/public/modo-uso') {
      if (modoUso instanceof Error) throw modoUso;
      return { modoUso };
    }
    if (path === '/public/documents/classes') return classes;
    return path.startsWith('/public/documents?') ? { data: [], total: 0, page: 1, limit: 12 } : [];
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PortalPageClient heroTitle="Portal" heroSubtitle="Documentos" />
    </QueryClientProvider>,
  );
}

describe('Filtro do Portal', () => {
  it.each([
    ['RED', 'Todas as categorias'],
    ['GED', 'Todas as classes'],
  ] as const)('should use the words of the %s mode, and filter by the chosen one', async (modoUso, todas) => {
    abrir(modoUso, [CONTRATOS]);

    fireEvent.click(await screen.findByRole('button', { name: todas }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([todas, '01.01 — Contratos']);
    fireEvent.click(screen.getByRole('option', { name: '01.01 — Contratos' }));

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/^\/public\/documents\?.*classeId=c1/)),
    );
  });

  it.each(['RED', 'GED'] as const)('should not offer a filter when there is nothing to choose, in %s', async (modoUso) => {
    abrir(modoUso, []);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/public/documents/classes'));

    expect(screen.getByRole('textbox', { name: 'Buscar por nome do documento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Todas/ })).not.toBeInTheDocument();
  });

  it('should still filter, without naming the wrong term, when the mode is unknown', async () => {
    abrir(new Error('sem rede'), [CONTRATOS]);

    expect(await screen.findByRole('button', { name: 'Todas' })).toBeInTheDocument();
  });
});
