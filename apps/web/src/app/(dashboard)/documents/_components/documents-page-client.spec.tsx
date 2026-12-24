import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { DocumentsPageClient } from './documents-page-client';

let mockSearch = '';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({}),
  usePathname: () => '/documents',
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
jest.mock('@/hooks/use-arquivos', () => ({ useArquivo: () => ({}) }));
jest.mock('@/hooks/use-dossies', () => ({ useDossie: () => ({}) }));
jest.mock('@/components/documents/explorer/documents-explorer', () => ({ DocumentsExplorer: () => null }));
jest.mock('@/components/documents/create-arquivo-dialog', () => ({ CreateArquivoDialog: () => null }));
jest.mock('@/components/documents/create-dossie-dialog', () => ({ CreateDossieDialog: () => null }));

describe('Lixeira no Acervo', () => {
  it.each([
    ['who can delete documents', { role: 'VIEWER', permissoes: ['DOCUMENTS_DELETE'] }, true],
    ['an administrator', { role: 'ADMIN' }, true],
    ['who cannot delete documents', { role: 'VIEWER', permissoes: ['DOCUMENTS_EDIT'] }, false],
  ])('should be linked only for who can open it: %s', (_case, user, visible) => {
    (useSession as jest.Mock).mockReturnValue({ data: { user } });
    render(<DocumentsPageClient />);

    const link = screen.queryByRole('link', { name: 'Lixeira' });
    expect(link?.getAttribute('href') ?? null).toBe(visible ? '/documents/lixeira' : null);
  });
});

describe('Protocolar no Acervo', () => {
  it.each([
    ['who can register documents', { role: 'VIEWER', permissoes: ['DOCUMENTS_CREATE'] }, true],
    ['an administrator', { role: 'ADMIN' }, true],
    ['who cannot register documents', { role: 'VIEWER', permissoes: ['DOCUMENTS_EDIT'] }, false],
  ])('should be offered only to who can do it: %s', (_case, user, visible) => {
    (useSession as jest.Mock).mockReturnValue({ data: { user } });
    mockSearch = 'view=documentos';
    render(<DocumentsPageClient />);

    const link = screen.queryByRole('link', { name: 'Protocolar' });
    expect(link?.getAttribute('href') ?? null).toBe(visible ? '/documents/upload' : null);
  });
});
