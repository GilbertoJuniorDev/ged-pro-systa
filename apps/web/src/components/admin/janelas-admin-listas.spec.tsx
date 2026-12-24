import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import { AuditLogTable } from './audit-logs/audit-log-table';
import { DepartamentoList } from './departamentos/departamento-list';
import { ErrorLogTable } from './error-logs/error-log-table';
import { ModuloList } from './modulos/modulo-list';
import { PermissaoList } from './permissoes/permissao-list';
import { UserList } from './user-list';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };

const USUARIO = { id: 'x1', name: 'Alvo', email: 'alvo@ged.local', role: 'VIEWER', isActive: true, departamentoIds: [], ...DATAS };
const AUDITORIA = {
  id: 'a1', usuarioId: 'u1', acao: 'UPDATE_PERMISSION', entidade: 'Permissao', entidadeId: 'p1', ipCliente: '10.0.0.1',
  userAgent: 'Firefox', dadosAnteriores: { nome: 'antigo' }, dadosNovos: { nome: 'novo' }, createdAt: DATAS.createdAt,
};
const ERRO = {
  id: 'e1', source: 'api', level: 'error', message: 'Falha ao gravar', code: null, statusCode: 500, stack: 'at gravar()',
  url: null, method: null, userId: null, userEmail: null, requestId: null, ip: null, userAgent: null, context: null,
  createdAt: DATAS.createdAt,
};

async function abrir(lista: ReactElement, dados: unknown): Promise<void> {
  api.get.mockResolvedValue(dados);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{lista}</QueryClientProvider>);
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

/** Abre o menu da linha e escolhe a ação. */
function escolher(linha: string, acao: string): void {
  fireEvent.click(screen.getByRole('button', { name: `Ações de ${linha}` }));
  fireEvent.click(screen.getByRole('menuitem', { name: acao }));
}

const esc = () => fireEvent.keyDown(document.body, { key: 'Escape' });

beforeEach(() => {
  jest.resetAllMocks();
  (useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'admin', role: 'SUPER_ADMIN', accessToken: 'token' } },
    update: jest.fn(),
  });
});

describe.each([
  { nome: 'departamento', lista: <DepartamentoList />, item: { nome: 'Alvo', sigla: 'ALV', descricao: null, icone: null, cor: null, usuariosCount: 0, documentosCount: 0, isActive: true }, abrirPor: 'Remover', titulo: 'Remover departamento?', confirmar: 'Remover', caminho: '/departments/x1' },
  { nome: 'módulo', lista: <ModuloList />, item: { nome: 'Alvo', slug: 'alvo', descricao: null, isActive: true }, abrirPor: 'Remover', titulo: 'Remover módulo?', confirmar: 'Remover', caminho: '/modules/x1' },
  { nome: 'permissão', lista: <PermissaoList />, item: { nome: 'Alvo', descricao: null, modulo: null }, abrirPor: 'Remover', titulo: 'Remover permissão?', confirmar: 'Remover', caminho: '/permissions/x1' },
  { nome: 'usuário', lista: <UserList />, item: USUARIO, abrirPor: 'Excluir usuário', titulo: 'Excluir usuário', confirmar: 'Excluir', caminho: '/users/x1' },
])('remover $nome', ({ lista, item, abrirPor, titulo, confirmar, caminho }) => {
  it('should name the item, close with Esc and delete only after confirming', async () => {
    api.delete.mockRejectedValueOnce(new Error('Falha simulada')).mockResolvedValueOnce(undefined);
    await abrir(lista, [{ id: 'x1', ...DATAS, ...item }]);
    const abrirJanela = () => {
      escolher('Alvo', abrirPor);
      return screen.getByRole('dialog', { name: titulo });
    };

    expect(abrirJanela()).toHaveAccessibleDescription(/Alvo/);
    esc();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.delete).not.toHaveBeenCalled();

    const botaoConfirmar = () => within(screen.getByRole('dialog')).getByRole('button', { name: confirmar });
    abrirJanela();
    fireEvent.click(botaoConfirmar());
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith(caminho, expect.anything()));
    await waitFor(() => expect(botaoConfirmar()).toBeEnabled()); // falhou: continua aberta

    fireEvent.click(botaoConfirmar());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.delete).toHaveBeenCalledTimes(2);
  });
});

it('should let the signed-in person edit themselves, but not deactivate or delete', async () => {
  await abrir(<UserList />, [{ ...USUARIO, id: 'admin', role: 'SUPER_ADMIN' }]);
  expect(screen.getByText('(você)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ações de Alvo' }));
  for (const [acao, verbo] of [['Desativar usuário', 'desativar'], ['Excluir usuário', 'excluir']]) {
    const item = screen.getByRole('menuitem', { name: acao });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveAccessibleDescription(`Você não pode ${verbo} o próprio usuário.`);
  }
  expect(screen.getByRole('menuitem', { name: 'Ver detalhes' })).toHaveAttribute('href', '/admin/users/admin');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Editar usuário' }));
  expect(screen.getByRole('dialog', { name: 'Editar Usuário' })).toBeInTheDocument();
});

it('should return focus to the audit row after its window closes', async () => {
  await abrir(<AuditLogTable />, { data: [AUDITORIA], total: 1, page: 1, limit: 20 });
  fireEvent.click(screen.getByText('Alterou permissão'));
  esc();
  await waitFor(() => expect(screen.getByRole('button', { name: /, Alterou permissão/ })).toHaveFocus());
});

it('should show the audit log in a read-only window that closes with Esc', async () => {
  await abrir(<AuditLogTable />, { data: [AUDITORIA], total: 1, page: 1, limit: 20 });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Alterou permissão'));

  const janela = screen.getByRole('dialog', { name: 'Detalhes do registro' });
  expect(janela).toHaveAccessibleDescription(/Alterou permissão/);
  expect(within(janela).getByText('antigo')).toBeInTheDocument();
  expect(within(janela).getByText('novo')).toBeInTheDocument();
  esc();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('should show the error log in a read-only window that closes with Esc', async () => {
  await abrir(<ErrorLogTable />, { data: [ERRO], total: 1, page: 1, limit: 20 });
  fireEvent.click(screen.getByRole('button', { name: 'Detalhes: Falha ao gravar' }));

  const janela = screen.getByRole('dialog', { name: 'API · ERROR' });
  expect(within(janela).getByText('Falha ao gravar')).toBeInTheDocument();
  expect(within(janela).getByText('at gravar()')).toBeInTheDocument();
  esc();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('should open the user permissions in a read-only window that closes with Esc', async () => {
  await abrir(<UserList />, [USUARIO]);
  escolher('Alvo', 'Gerenciar permissões');

  expect(screen.getByRole('dialog', { name: 'Permissões' })).toHaveAccessibleDescription('Alvo');
  esc();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

describe('departamentos na lista de usuários', () => {
  const DEPARTAMENTOS = ['Financeiro', 'Jurídico', 'Obras', 'Protocolo', 'Arquivo morto'].map((nome, i) => ({
    id: `d${i}`, nome, sigla: `D${i}`, descricao: null, icone: null, cor: null, usuariosCount: 0, documentosCount: 0,
    isActive: nome !== 'Arquivo morto', ...DATAS,
  }));
  const celula = () => within(screen.getByRole('table')).getAllByRole('cell')[2];

  async function abrirCom(usuario: object, departamentos: () => Promise<unknown> = async () => DEPARTAMENTOS) {
    api.get.mockImplementation((caminho: string) =>
      caminho === '/departments' ? departamentos() : Promise.resolve([{ ...USUARIO, ...usuario }]),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><UserList /></QueryClientProvider>);
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }

  it('should name the departments of the user and tell an inactive one', async () => {
    await abrirCom({ departamentoIds: ['d1', 'd4'] });
    expect(celula()).toHaveTextContent('Arquivo morto (inativo)');
    expect(celula()).toHaveTextContent('Jurídico');
  });

  it('should show three and open the rest on request', async () => {
    await abrirCom({ departamentoIds: ['d0', 'd1', 'd2', 'd3', 'd4'] });
    expect(celula()).not.toHaveTextContent('Protocolo');

    fireEvent.click(screen.getByRole('button', { name: 'Mais 2 departamentos de Alvo' }));
    expect(celula()).toHaveTextContent('Protocolo');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menos departamentos de Alvo' }));
    expect(celula()).not.toHaveTextContent('Protocolo');
  });

  it('should say that administrators reach every department', async () => {
    await abrirCom({ role: 'ADMIN', departamentoIds: ['d1'] });
    expect(celula()).toHaveTextContent('Todos');
  });

  it('should say when there is none', async () => {
    await abrirCom({ departamentoIds: [] });
    expect(celula()).toHaveTextContent('Nenhum');
  });

  it('should give the number when the names do not load', async () => {
    await abrirCom({ departamentoIds: ['d1', 'd2'] }, async () => { throw new Error('fora do ar'); });
    expect(celula()).toHaveTextContent('2 departamentos');
  });
});
