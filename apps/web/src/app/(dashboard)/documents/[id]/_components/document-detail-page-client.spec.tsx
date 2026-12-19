import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { DocumentDetailPageClient } from './document-detail-page-client';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const DOCUMENTO = {
  id: 'doc-1', nome: 'Contrato', descricao: null, validade: '2030-01-01', vencido: false, nivelAcesso: 'PUBLICO',
  departamentoId: null, classeId: null, classe: null, dossieId: null, numeroProtocolo: '2026/000001',
  dataDocumento: '2026-01-02', arquivoNome: 'c.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 10,
  createdAt: '2026-01-02T12:00:00Z', updatedAt: '2026-01-02T12:00:00Z', exclusaoPendente: null,
  acessoDepartamentoIds: [], acessoUsuarioIds: [],
};

it('mostra a Validade no dia gravado, e não na véspera', async () => {
  (useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'u1', role: 'ADMIN', accessToken: 't', modoUso: 'RED', departamentos: [] } },
    status: 'authenticated',
  });
  jest.mocked(apiClient.get).mockImplementation((path) =>
    Promise.resolve(path === '/documents/doc-1' ? DOCUMENTO : { data: [], total: 0, page: 1, limit: 20 }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DocumentDetailPageClient id="doc-1" />
    </QueryClientProvider>,
  );

  expect(await screen.findByText('01/01/2030')).toBeInTheDocument();
});
