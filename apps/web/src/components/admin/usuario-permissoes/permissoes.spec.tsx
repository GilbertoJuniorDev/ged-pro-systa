import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { CreateUserForm } from '../create-user-form';
import { UsuarioPermissoesModal } from './usuario-permissoes-modal';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);
const CRIADO = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const modulo = (id: string, nome: string, icone: string | null) => ({ id, nome, slug: id, icone, ordem: 1, isActive: true, descricao: null, ...CRIADO });
const permissao = (nome: string, moduloId: string | null, descricao: string | null = null) => ({ id: `id-${nome}`, nome, descricao, moduloId, modulo: null, ...CRIADO });

const RESPOSTAS: Record<string, unknown> = {
  '/modules': [
    modulo('logs', 'Logs', 'AlertTriangle'),
    modulo('settings', 'Configurações', 'Settings'),
    modulo('documentos', 'Documentos', 'FileText'),
    modulo('extra', 'Extra', 'IconeQueNaoExiste'),
  ],
  '/permissions': [
    permissao('DOCUMENTS_CREATE', 'documentos', 'Criar documentos'),
    permissao('DOCUMENT_SERIES_MANAGE', 'documentos', 'Gerir o Plano de Classificação e publicar Temporalidades'),
    permissao('DOCUMENTS_CLASSIFY', 'documentos'),
    permissao('DOCUMENTS_EDIT', 'documentos'),
    permissao('RELATORIOS_EXPORTAR', null, 'Exportar relatórios'),
  ],
  '/departments': [],
  '/users/u1/permissions': [{ id: 'up1', usuarioId: 'u1', permissaoId: 'id-DOCUMENTS_CREATE', permissaoNome: 'DOCUMENTS_CREATE', permissaoDescricao: null, ...CRIADO }],
};

const TELAS = [
  ['cadastro de usuário', <CreateUserForm key="c" />],
  ['janela de permissões', <UsuarioPermissoesModal key="p" userId="u1" userName="Ana" onClose={jest.fn()} />],
] as const;

async function abrir(tela: ReactElement, { modoUso = 'GED', role = 'SUPER_ADMIN' } = {}): Promise<HTMLElement> {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'admin', role, modoUso, accessToken: 't' } },
    update: jest.fn(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(<QueryClientProvider client={client}>{tela}</QueryClientProvider>);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  return container;
}

beforeEach(() => {
  jest.resetAllMocks();
  api.get.mockImplementation(async (caminho: string) => RESPOSTAS[caminho]);
});

describe.each(TELAS)('%s', (_nome, tela) => {
  it('should draw the module icons and name every permission without codes', async () => {
    const container = await abrir(tela);

    for (const nome of ['Logs', 'Configurações', 'Documentos', 'Extra']) {
      expect(screen.getByRole('group', { name: nome }).querySelector('svg')).toBeInTheDocument();
    }
    expect(screen.getByRole('checkbox', { name: /^Protocolar documentos/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /^Gerenciar Plano de Classificação/ })).toBeInTheDocument();
    // Criada pela tela Permissões: sem tradução, continua escolhível e legível.
    expect(
      within(screen.getByRole('group', { name: 'Sem módulo' })).getByRole('checkbox', { name: /^Relatorios Exportar.*Exportar relatórios/ }),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/AlertTriangle|Settings|FileText|IconeQueNaoExiste|[A-Z]+_[A-Z]+/);
  });

  it('should use the words of RED, keeping every permission', async () => {
    const container = await abrir(tela, { modoUso: 'RED' });

    expect(screen.getByRole('checkbox', { name: /^Gerenciar categorias/ })).toBeInTheDocument();
    // No RED, a mesma permissão libera a troca da Categoria.
    expect(screen.getByRole('checkbox', { name: /^Classificar documentos.*trocar a categoria/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Temporalidade|Plano de Classificação|Classe|transferir/i);
    const permissoes = screen.getAllByRole('checkbox', { name: /^(?!Todos)/ });
    expect(permissoes).toHaveLength(5);
  });

  it('should say that only the Super Admin sees the list, instead of "none"', async () => {
    api.get.mockImplementation(async (caminho: string) => {
      if (caminho === '/modules' || caminho === '/permissions') throw new Error('Acesso negado');
      return RESPOSTAS[caminho];
    });
    await abrir(tela, { role: 'ADMIN' });

    expect(screen.getByText('Só o Super Admin vê e altera as permissões.')).toBeInTheDocument();
    expect(screen.queryByText(/^Nenhum.*permiss/)).not.toBeInTheDocument();
  });
});

it('should send the permissions chosen, one by one or the whole module', async () => {
  await abrir(<CreateUserForm />);
  const documentos = within(screen.getByRole('group', { name: 'Documentos' }));
  fireEvent.click(documentos.getByRole('checkbox', { name: 'Todos' }));
  fireEvent.click(documentos.getByRole('checkbox', { name: /^Editar documentos/ }));

  const marcada = (nome: RegExp) => documentos.getByRole('checkbox', { name: nome });
  expect(marcada(/^Protocolar documentos/)).toBeChecked();
  expect(marcada(/^Editar documentos/)).not.toBeChecked();
});

it('should show what the user has and save each click', async () => {
  await abrir(<UsuarioPermissoesModal userId="u1" userName="Ana" onClose={jest.fn()} />);
  const protocolar = screen.getByRole('checkbox', { name: /^Protocolar documentos/ });
  expect(protocolar).toBeChecked();

  fireEvent.click(protocolar);
  await waitFor(() =>
    expect(api.delete).toHaveBeenCalledWith('/users/u1/permissions/id-DOCUMENTS_CREATE', expect.anything()),
  );
  await waitFor(() => expect(protocolar).toBeEnabled());
  fireEvent.click(screen.getByRole('checkbox', { name: /^Editar documentos/ }));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/users/u1/permissions', { permissaoId: 'id-DOCUMENTS_EDIT' }, expect.anything()),
  );
});

it('should not show everything unchecked when the permissions of the user do not load', async () => {
  api.get.mockImplementation(async (caminho: string) => {
    if (caminho.startsWith('/users/')) throw new Error('fora do ar');
    return RESPOSTAS[caminho];
  });
  await abrir(<UsuarioPermissoesModal userId="u1" userName="Ana" onClose={jest.fn()} />);

  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar as permissões deste usuário.');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
