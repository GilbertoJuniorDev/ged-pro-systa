import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { PERFIL_PRONTO, type EdicaoDePerfisDto, type PerfilDto } from '@ged/types';
import { apiClient } from '@/lib/api-client';
import { PerfisPermissoes } from './perfis-permissoes';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);

const PERFIS: readonly PerfilDto[] = [
  { id: PERFIL_PRONTO.AUDITOR, nome: 'Auditor', escopo: 'EMPRESA', descricao: 'Consulta os registros.', permissoes: ['CONSULTAR_AUDITORIA'], pessoas: 1 },
  { id: PERFIL_PRONTO.CONSULTA, nome: 'Consulta', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR', 'BAIXAR'], pessoas: 0 },
  {
    id: PERFIL_PRONTO.GESTOR_DOCUMENTAL, nome: 'Gestor documental', escopo: 'DEPARTAMENTO', descricao: null,
    permissoes: ['VISUALIZAR', 'BAIXAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'], pessoas: 3,
  },
];

const PODE_TUDO: EdicaoDePerfisDto = { impedimentos: {}, permissoesQueFaltam: [] };

interface Respostas {
  readonly perfis?: readonly PerfilDto[] | Error;
  readonly edicao?: EdicaoDePerfisDto | Error;
}

function abrir(modoUso: 'RED' | 'GED', { perfis = PERFIS, edicao = PODE_TUDO }: Respostas = {}): Promise<unknown> {
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: { user: { modoUso, accessToken: 't' } } });
  api.get.mockImplementation((caminho) => {
    const resposta = caminho === '/perfis' ? perfis : edicao;
    return resposta instanceof Error ? Promise.reject(resposta) : Promise.resolve(resposta);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PerfisPermissoes />
    </QueryClientProvider>,
  );
  return perfis instanceof Error
    ? screen.findAllByText('Erro ao carregar os perfis.')
    : screen.findAllByRole('columnheader', { name: 'Auditor' });
}

const matriz = (nome: string) => screen.getByRole('table', { name: nome });
const colunas = (nome: string) => within(matriz(nome)).getAllByRole('columnheader').map((c) => c.textContent);

/** O que a matriz diz, por permissão, na ordem das colunas de perfil. */
function linha(tabela: string, permissao: string): (string | null)[] {
  const row = within(matriz(tabela)).getByText(permissao, { exact: true }).closest('tr');
  if (!row) throw new Error(`Permissão ${permissao} fora da matriz.`);
  return within(row).getAllByRole('cell').slice(1).map((c) => within(c).getByText(/^(Sim|Não)$/).textContent);
}

const DA_EMPRESA = 'Permissões dos perfis da empresa';
const DO_DEPARTAMENTO = 'Permissões dos perfis do departamento';

const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }));
const digitar = (rotulo: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });
const caixa = (nome: string) => screen.getByRole('checkbox', { name: nome });
async function acao(perfil: string, nome: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: `Ações de ${perfil}` }));
  return within(screen.getByRole('menu', { name: `Ações de ${perfil}` })).getByRole('menuitem', { name: nome });
}
const escolher = async (perfil: string, nome: string) => fireEvent.click(await acao(perfil, nome));

beforeEach(() => {
  jest.resetAllMocks();
  api.post.mockResolvedValue({});
  api.patch.mockResolvedValue({});
  api.delete.mockResolvedValue(undefined);
});

it('should show the perfis of the empresa and of the departamento in separate matrices', async () => {
  await abrir('GED');

  expect(colunas(DA_EMPRESA)).toEqual(['Permissão', 'Auditor']);
  expect(colunas(DO_DEPARTAMENTO)).toEqual(['Permissão', 'Consulta', 'Gestor documental']);
  expect(linha(DA_EMPRESA, 'Consultar Auditoria')).toEqual(['Sim']);
  expect(linha(DA_EMPRESA, 'Gerenciar departamentos')).toEqual(['Não']);
  expect(linha(DO_DEPARTAMENTO, 'Baixar')).toEqual(['Sim', 'Sim']);
  expect(linha(DO_DEPARTAMENTO, 'Aprovar exclusão')).toEqual(['Não', 'Sim']);
  expect(linha(DO_DEPARTAMENTO, 'Acessar sigilosos')).toEqual(['Não', 'Não']);
});

it('should explain each permissão and each perfil in plain words, with no code', async () => {
  await abrir('GED');

  expect(screen.getByText('Consulta os registros.')).toBeInTheDocument();
  expect(screen.getByText('Dar entrada de novos Documentos no Acervo.')).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/[A-Z]+_[A-Z]+|VISUALIZAR/);
});

it('should leave out Gestão documental and use the names of the RED', async () => {
  await abrir('RED');

  const departamento = within(matriz(DO_DEPARTAMENTO));
  expect(departamento.queryByText('Transferir e recolher')).not.toBeInTheDocument();
  expect(departamento.queryByText('Aprovar exclusão')).not.toBeInTheDocument();
  expect(departamento.queryByText('Classificar')).not.toBeInTheDocument();
  expect(linha(DO_DEPARTAMENTO, 'Definir categoria')).toEqual(['Não', 'Sim']);
  expect(document.body.textContent).not.toMatch(/Classe|Temporalidade|Fase/);
});

it('should say when the perfis could not be loaded', async () => {
  await abrir('GED', { perfis: new Error('fora do ar') });

  expect(screen.getAllByText('Erro ao carregar os perfis.')).toHaveLength(4);
});

describe('criar', () => {
  it('should create a perfil of the departamento with Visualizar locked on', async () => {
    await abrir('GED');
    clicar('Novo perfil do departamento');
    expect(caixa('Visualizar')).toBeChecked();
    expect(caixa('Visualizar')).toBeDisabled();
    expect(screen.queryByRole('checkbox', { name: 'Consultar Auditoria' })).not.toBeInTheDocument();

    digitar(/^Nome/, '  Digitalização ');
    fireEvent.click(caixa('Protocolar'));
    fireEvent.click(caixa('Baixar'));
    clicar('Criar perfil');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith(
      '/perfis',
      { nome: 'Digitalização', descricao: null, escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR'] },
      { token: 't' },
    );
  });

  it('should create a perfil of the empresa with the permissões of the empresa only', async () => {
    await abrir('GED');
    clicar('Novo perfil da empresa');
    expect(screen.queryByRole('checkbox', { name: 'Visualizar' })).not.toBeInTheDocument();
    digitar(/^Nome/, 'Cadastro');
    digitar(/^Descrição/, 'Cuida dos departamentos.');
    fireEvent.click(caixa('Gerenciar departamentos'));
    clicar('Criar perfil');

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0]?.[1]).toEqual({
      nome: 'Cadastro', descricao: 'Cuida dos departamentos.', escopo: 'EMPRESA', permissoes: ['GERENCIAR_DEPARTAMENTOS'],
    });
  });

  it('should ask for the nome before sending', async () => {
    await abrir('GED');
    clicar('Novo perfil da empresa');
    clicar('Criar perfil');

    expect(await screen.findByText('Informe ao menos 2 caracteres.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('should keep the dialog and what was typed when the API refuses', async () => {
    api.post.mockRejectedValue(new Error('Já existe um perfil da empresa com o nome "Auditor".'));
    await abrir('GED');
    clicar('Novo perfil da empresa');
    digitar(/^Nome/, 'Auditor');
    clicar('Criar perfil');

    await waitFor(() => expect(screen.getByRole('button', { name: 'Criar perfil' })).toBeEnabled());
    expect(screen.getByLabelText(/^Nome/)).toHaveValue('Auditor');
  });

  it('should disable, saying why, what the person cannot give', async () => {
    await abrir('GED', { edicao: { impedimentos: {}, permissoesQueFaltam: ['ACESSAR_SIGILOSOS', 'TROCAR_MODO_USO'] } });
    clicar('Novo perfil do departamento');

    expect(caixa('Baixar')).toBeEnabled();
    expect(caixa('Acessar sigilosos')).toBeDisabled();
    expect(caixa('Acessar sigilosos')).toHaveAccessibleDescription(/Você não tem esta permissão em todos os departamentos\./);
  });

  it('should explain, instead of offering, a perfil of the departamento to who does not act in all of them', async () => {
    await abrir('GED', { edicao: { impedimentos: {}, permissoesQueFaltam: ['VISUALIZAR', 'BAIXAR'] } });

    expect(await screen.findByRole('button', { name: 'Novo perfil da empresa' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo perfil do departamento' })).not.toBeInTheDocument();
    expect(screen.getByText(/precisa da permissão "Acessar todos os departamentos"/)).toBeInTheDocument();
  });
});

describe('editar', () => {
  it('should send only what changed', async () => {
    await abrir('GED');
    await escolher('Gestor documental', 'Editar');
    expect(screen.getByText(/3 pessoas têm este perfil/)).toBeInTheDocument();
    fireEvent.click(caixa('Baixar'));
    clicar('Salvar');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.patch).toHaveBeenCalledWith(
      `/perfis/${PERFIL_PRONTO.GESTOR_DOCUMENTAL}`,
      { permissoes: ['VISUALIZAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'] },
      { token: 't' },
    );
  });

  it('should rename without touching the permissões', async () => {
    await abrir('GED');
    await escolher('Auditor', 'Editar');
    digitar(/^Nome/, 'Auditoria interna');
    clicar('Salvar');

    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    expect(api.patch.mock.calls[0]?.[1]).toEqual({ nome: 'Auditoria interna' });
  });

  it('should keep, in the RED, the permissões it does not show', async () => {
    await abrir('RED');
    await escolher('Gestor documental', 'Editar');
    expect(caixa('Definir categoria')).toBeChecked();
    for (const oculta of ['Classificar', 'Transferir e recolher', 'Aprovar exclusão']) {
      expect(screen.queryByRole('checkbox', { name: oculta })).not.toBeInTheDocument();
    }
    fireEvent.click(caixa('Baixar'));
    clicar('Salvar');

    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    expect(api.patch.mock.calls[0]?.[1]).toEqual({ permissoes: ['VISUALIZAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'] });
  });

  it('should close without asking when a mark was undone', async () => {
    await abrir('GED');
    await escolher('Consulta', 'Editar');
    fireEvent.click(caixa('Baixar'));
    fireEvent.click(caixa('Baixar'));
    clicar('Cancelar');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should say why a perfil cannot be changed, naming a permissão the RED hides', async () => {
    await abrir('RED', {
      edicao: {
        impedimentos: { [PERFIL_PRONTO.AUDITOR]: 'PERFIL_PROPRIO', [PERFIL_PRONTO.GESTOR_DOCUMENTAL]: 'FALTAM_PERMISSOES' },
        permissoesQueFaltam: ['APROVAR_EXCLUSAO', 'ACESSAR_SIGILOSOS'],
      },
    });

    const editar = await acao('Gestor documental', 'Editar');
    expect(editar).toHaveAttribute('aria-disabled', 'true');
    expect(editar).toHaveAccessibleDescription(
      'Você não tem, em todos os departamentos, "Aprovar exclusão (só no GED)".',
    );
    expect(await acao('Auditor', 'Editar')).toHaveAccessibleDescription('Você tem este perfil. Peça a outra pessoa.');
  });

  it('should leave the Administrador to the Super Admin', async () => {
    await abrir('GED', { edicao: { impedimentos: { [PERFIL_PRONTO.AUDITOR]: 'SO_SUPER_ADMIN' }, permissoesQueFaltam: [] } });

    expect(await acao('Auditor', 'Remover')).toHaveAccessibleDescription('Só o Super Admin altera este perfil.');
  });
});

describe('remover', () => {
  it('should remove a perfil nobody has, after confirming', async () => {
    await abrir('GED');
    await escolher('Consulta', 'Remover');
    expect(api.delete).not.toHaveBeenCalled();
    clicar('Remover');

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith(`/perfis/${PERFIL_PRONTO.CONSULTA}`, { token: 't' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('should refuse a perfil in use, saying how many people have it', async () => {
    await abrir('GED');

    expect(within(screen.getByRole('table', { name: 'Perfis do departamento' })).getByText('3 pessoas')).toBeInTheDocument();
    expect(await acao('Gestor documental', 'Remover')).toHaveAccessibleDescription(
      '3 pessoas têm este perfil. Dê outro a elas antes.',
    );
    expect(await acao('Auditor', 'Remover')).toHaveAccessibleDescription('1 pessoa tem este perfil. Dê outro a ela antes.');
  });
});

it('should show the perfis and offer nothing to change when what can be changed is unknown', async () => {
  await abrir('GED', { edicao: new Error('fora do ar') });

  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível saber o que você pode mudar.');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(linha(DA_EMPRESA, 'Consultar Auditoria')).toEqual(['Sim']);
});
