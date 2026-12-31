import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useUploadDocument, type UploadDocumentPayload } from './use-documents';

jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { accessToken: 't' } }, status: 'authenticated' }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const wrapper = ({ children }: { readonly children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

async function campos(extra: Partial<UploadDocumentPayload>): Promise<FormData> {
  const upload = jest.spyOn(apiClient, 'upload').mockResolvedValue({ id: 'doc-1', numeroProtocolo: '2026/000001' });
  const { result } = renderHook(() => useUploadDocument(), { wrapper });
  await act(() =>
    result.current.mutateAsync({
      file: new File(['x'], 'a.pdf', { type: 'application/pdf' }),
      departamentoId: 'dept-1',
      tipoDocumentalId: 'tipo-1',
      origem: 'NATO_DIGITAL',
      ...extra,
    }),
  );
  return upload.mock.calls.at(-1)?.[1] as FormData;
}

describe('useUploadDocument', () => {
  afterEach(() => jest.restoreAllMocks());

  it('should send the Fundamento and its text when the document has one', async () => {
    const formulario = await campos({ nivelAcesso: 'RESTRITO', fundamento: 'OUTRO', fundamentoTexto: 'Acordo' });

    expect(formulario.get('fundamento')).toBe('OUTRO');
    expect(formulario.get('fundamentoTexto')).toBe('Acordo');
  });

  it('should send neither when the document is Público', async () => {
    const formulario = await campos({ nivelAcesso: 'PUBLICO' });

    expect(formulario.has('fundamento')).toBe(false);
    expect(formulario.has('fundamentoTexto')).toBe(false);
  });
});
