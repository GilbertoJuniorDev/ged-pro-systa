import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { DocumentsPageClient } from './documents-page-client';
import { comPerfil, perfilCom } from '../../../../../test/perfil';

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

const FIN = { id: 'dept-fin', nome: 'Financeiro' };

function abrir(permissao: PermissaoDoDepartamento) {
  (useSession as jest.Mock).mockReturnValue({ data: { user: { role: 'VIEWER', departamentoAtivo: FIN } } });
  render(<DocumentsPageClient />, comPerfil(perfilCom([{ ...FIN, permissoes: [permissao] }])));
}

describe('Lixeira no Acervo', () => {
  it.each<[string, PermissaoDoDepartamento, boolean]>([
    ['who can delete documents', 'EXCLUIR', true],
    ['who cannot delete documents', 'EDITAR_DOCUMENTOS', false],
  ])('should be linked only for who can open it: %s', (_case, permissao, visible) => {
    abrir(permissao);

    const link = screen.queryByRole('link', { name: 'Lixeira' });
    expect(link?.getAttribute('href') ?? null).toBe(visible ? '/documents/lixeira' : null);
  });
});

describe('Protocolar no Acervo', () => {
  it.each<[string, PermissaoDoDepartamento, boolean]>([
    ['who can register documents', 'PROTOCOLAR', true],
    ['who cannot register documents', 'EDITAR_DOCUMENTOS', false],
  ])('should be offered only to who can do it: %s', (_case, permissao, visible) => {
    mockSearch = 'view=documentos';
    abrir(permissao);

    const link = screen.queryByRole('link', { name: 'Protocolar' });
    expect(link?.getAttribute('href') ?? null).toBe(visible ? '/documents/upload' : null);
  });
});
