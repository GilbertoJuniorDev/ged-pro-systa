import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { AuditLogTable } from './audit-logs/audit-log-table';
import { DepartamentoList } from './departamentos/departamento-list';
import { ErrorLogTable } from './error-logs/error-log-table';
import { PerfisPermissoes } from './perfis/perfis-permissoes';
import { UserList } from './user-list';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);
const DATAS = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };

const USUARIO = { id: 'x1', name: 'Alvo', email: 'alvo@ged.local', superAdmin: false, isActive: true, convite: null, ultimoAcessoEm: null, perfilEmpresa: null, departamentos: [], ...DATAS };
const AUDITORIA = {
  id: 'a1', usuarioId: 'u1', usuarioNome: 'Ana Lima', pessoaNome: null, acao: 'UPDATE_PERMISSION', entidade: 'Permissao', entidadeId: 'p1', ipCliente: '10.0.0.1',
  userAgent: 'Firefox', dadosAnteriores: { nome: 'antigo' }, dadosNovos: { nome: 'novo' }, itemSigiloso: false, createdAt: DATAS.createdAt,
};
const ERRO = {
  id: 'e1', source: 'api', level: 'error', message: 'Falha ao gravar', code: null, statusCode: 500, stack: 'at gravar()',
  url: null, method: null, userId: null, userEmail: null, requestId: null, ip: null, userAgent: null, context: null,
  createdAt: DATAS.createdAt,
};

/** Quem está conectado pode dar, alterar e remover qualquer perfil. */
const PODE_TUDO: Readonly<Record<string, unknown>> = {
  '/perfis/concessao': { empresa: {}, departamentos: {}, demaisDepartamentos: {} },
  '/perfis/edicao': { impedimentos: {}, permissoesQueFaltam: [] },
};

async function abrir(lista: ReactElement, dados: unknown): Promise<void> {
  api.get.mockImplementation((caminho: string) => Promise.resolve(PODE_TUDO[caminho] ?? dados));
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
    data: { user: { id: 'admin', superAdmin: true, accessToken: 'token' } },
    update: jest.fn(),
  });
});

describe.each([
  { nome: 'departamento', lista: <DepartamentoList />, item: { nome: 'Alvo', sigla: 'ALV', descricao: null, icone: null, cor: null, usuariosCount: 0, documentosCount: 0, isActive: true }, abrirPor: 'Remover', titulo: 'Remover departamento?', confirmar: 'Remover', caminho: '/departments/x1' },
  { nome: 'perfil', lista: <PerfisPermissoes />, item: { nome: 'Alvo', escopo: 'EMPRESA', descricao: null, permissoes: [], pessoas: 0 }, abrirPor: 'Remover', titulo: 'Remover perfil?', confirmar: 'Remover', caminho: '/perfis/x1' },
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
  await abrir(<UserList />, [{ ...USUARIO, id: 'admin', superAdmin: true }]);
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

describe('Convite na lista de usuários', () => {
  const comConvite = (convite: object, extra: object = {}) => [
    { ...USUARIO, convite: { enviado: true, vencido: false, expiraEm: '2027-01-05T12:00:00Z', ...convite }, ...extra },
  ];
  const abrirMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Ações de Alvo' }));

  it.each<[convite: object, andamento: string, extra?: object]>([
    [{}, 'Vence em 05/01/2027'],
    [{ vencido: true }, 'Venceu em 05/01/2027: reenvie o Convite'],
    [{ enviado: false }, 'E-mail não enviado: reenvie o Convite'],
    [{}, 'O link não vale com o usuário inativo', { isActive: false }],
  ])('should show who has not accepted, and what is missing: %j', async (convite, andamento, extra = {}) => {
    await abrir(<UserList />, comConvite(convite, extra));

    expect(screen.getByText('Convite pendente')).toBeInTheDocument();
    expect(screen.queryByText('Ativo')).not.toBeInTheDocument();
    expect(screen.getByText(andamento)).toBeInTheDocument();
    expect(screen.getByText('Ainda não entrou')).toBeInTheDocument();
  });

  it.each([
    [true, 'success', /O link anterior deixou de valer\. O Convite foi enviado para alvo@ged\.local\./],
    [false, 'warning', /O e-mail com o Convite não foi enviado/],
  ] as const)('should send it again and say whether the e-mail left (%s)', async (enviado, tipo, mensagem) => {
    api.post.mockResolvedValue(comConvite({ enviado })[0]);
    await abrir(<UserList />, comConvite({ vencido: true }));

    escolher('Alvo', 'Reenviar Convite');

    await waitFor(() => expect(toast[tipo]).toHaveBeenCalledWith(expect.stringMatching(mensagem), ...(enviado ? [] : [expect.anything()])));
    expect(api.post).toHaveBeenCalledWith('/users/x1/convite', undefined, { token: 'token' });
  });

  it('should ask to activate an inactive person first', async () => {
    await abrir(<UserList />, comConvite({}, { isActive: false }));
    expect(screen.getByText('Inativo')).toBeInTheDocument();
    abrirMenu();

    const reenviar = screen.getByRole('menuitem', { name: 'Reenviar Convite' });
    expect(reenviar).toHaveAttribute('aria-disabled', 'true');
    expect(reenviar).toHaveAccessibleDescription('Ative o usuário antes de reenviar o Convite.');
  });

  it('should show the last login of who has a password, and offer no Convite', async () => {
    const ultimoAcessoEm = '2026-12-20T15:30:00Z';
    await abrir(<UserList />, [{ ...USUARIO, ultimoAcessoEm }]);
    abrirMenu();

    const texto = new Date(ultimoAcessoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    expect(screen.getByText(texto)).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Reenviar Convite' })).not.toBeInTheDocument();
  });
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

describe('departamentos na lista de usuários', () => {
  const DEPARTAMENTOS = ['Financeiro', 'Jurídico', 'Obras', 'Protocolo', 'Arquivo morto'].map((nome, i) => ({
    id: `d${i}`, nome, sigla: `D${i}`, descricao: null, icone: null, cor: null, usuariosCount: 0, documentosCount: 0,
    isActive: nome !== 'Arquivo morto', ...DATAS,
  }));
  const celula = (coluna = 2) => within(screen.getByRole('table')).getAllByRole('cell')[coluna];
  const em = (...ids: string[]) => ({
    departamentos: ids.map((departamentoId) => ({ departamentoId, perfil: { id: 'consulta', nome: 'Consulta' } })),
  });
  const PERFIS = [
    { id: 'adm', nome: 'Direção', escopo: 'EMPRESA', descricao: null, permissoes: ['ACESSAR_TODOS_DEPARTAMENTOS'] },
    { id: 'aud', nome: 'Auditor', escopo: 'EMPRESA', descricao: null, permissoes: ['CONSULTAR_AUDITORIA'] },
  ];

  const RESPOSTAS: Readonly<Record<string, unknown>> = {
    '/perfis': PERFIS,
    '/perfis/concessao': {
      empresa: {},
      departamentos: { d1: {}, d2: { consulta: ['ACESSAR_SIGILOSOS'] } },
      demaisDepartamentos: { consulta: ['EXCLUIR', 'ACESSAR_SIGILOSOS'] },
    },
  };

  async function abrirCom(usuario: object, departamentos: () => Promise<unknown> = async () => DEPARTAMENTOS) {
    api.get.mockImplementation((caminho: string) =>
      caminho === '/departments'
        ? departamentos()
        : Promise.resolve(RESPOSTAS[caminho] ?? [{ ...USUARIO, ...usuario }]),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><UserList /></QueryClientProvider>);
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }

  it('should name the departments of the user with the perfil in each, and tell an inactive one', async () => {
    await abrirCom(em('d1', 'd4'));
    expect(celula()).toHaveTextContent('Arquivo morto (inativo): Consulta');
    expect(celula()).toHaveTextContent('Jurídico: Consulta');
  });

  it('should show three and open the rest on request', async () => {
    await abrirCom(em('d0', 'd1', 'd2', 'd3', 'd4'));
    expect(celula()).not.toHaveTextContent('Protocolo');

    fireEvent.click(screen.getByRole('button', { name: 'Mais 2 departamentos de Alvo' }));
    expect(celula()).toHaveTextContent('Protocolo');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menos departamentos de Alvo' }));
    expect(celula()).not.toHaveTextContent('Protocolo');
  });

  it.each([
    ['the perfil of the company', { ...em('d1'), perfilEmpresa: { id: 'adm', nome: 'Direção' } }, 'Direção'],
    ['the Super Admin', { superAdmin: true }, 'Super Admin'],
  ])('should say that %s reaches every department', async (_quem, usuario, perfil) => {
    await abrirCom(usuario);
    expect(celula(1)).toHaveTextContent(perfil);
    expect(celula()).toHaveTextContent('Todos');
  });

  it('should not offer to deactivate or remove who has permissions the signed-in person lacks, and say why', async () => {
    const acao = (nome: string) => screen.getByRole('menuitem', { name: nome });
    await abrirCom(em('d0', 'd1'));
    fireEvent.click(screen.getByRole('button', { name: /^Ações/ }));

    for (const [nome, faltam] of [
      ['Desativar usuário', '"Excluir"'],
      ['Excluir usuário', '"Excluir", "Acessar sigilosos"'],
    ] as const) {
      expect(acao(nome)).toHaveAttribute('aria-disabled', 'true');
      expect(acao(nome)).toHaveAccessibleDescription(
        `Só age nesta conta quem tem as permissões dela. Você não tem ${faltam}.`,
      );
    }
    expect(acao('Editar usuário')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it.each([
    [true, 'Desativar usuário', false],
    [false, 'Ativar usuário', true],
  ])('should count Acessar sigilosos to activate and to remove, but not to deactivate (active: %s)', async (isActive, nome, bloqueado) => {
    const bloqueada = (item: string) => screen.getByRole('menuitem', { name: item }).getAttribute('aria-disabled') === 'true';
    await abrirCom({ ...em('d2'), isActive });
    fireEvent.click(screen.getByRole('button', { name: /^Ações/ }));

    expect(bloqueada(nome)).toBe(bloqueado);
    expect(bloqueada('Excluir usuário')).toBe(true);
  });

  it('should offer both for who has the perfil only where the signed-in person can take it away', async () => {
    await abrirCom(em('d1'));
    fireEvent.click(screen.getByRole('button', { name: /^Ações/ }));

    expect(screen.getByRole('menuitem', { name: 'Desativar usuário' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('should show the perfil of the company of who only reaches the own departments', async () => {
    await abrirCom({ ...em('d1'), perfilEmpresa: { id: 'aud', nome: 'Auditor' } });
    expect(celula(1)).toHaveTextContent('Auditor');
    expect(celula()).toHaveTextContent('Jurídico: Consulta');
  });

  it('should say when there is none', async () => {
    await abrirCom({});
    expect(celula()).toHaveTextContent('Nenhum');
  });

  it('should give the number when the names do not load', async () => {
    await abrirCom(em('d1', 'd2'), async () => { throw new Error('fora do ar'); });
    expect(celula()).toHaveTextContent('2 departamentos');
  });
});
