import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { DepartmentListItemDto } from '@ged/types';
import { PerfilProvider } from '@/providers/perfil-provider';
import { ApiError, apiClient } from '@/lib/api-client';
import { useDepartmentDetails } from '@/hooks/use-departments';
import { CreateDepartamentoDialog } from './create-departamento-dialog';
import { DepartamentoList } from './departamento-list';
import { EditDepartamentoDialog } from './edit-departamento-dialog';
import { comPerfil, perfilCom } from '../../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({
  ApiError: jest.requireActual('@/lib/api-client').ApiError,
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  setDepartmentRefusedHandler: jest.fn(),
}));

const api = jest.mocked(apiClient);
const onClose = jest.fn();
const update = jest.fn();

const FIN: DepartmentListItemDto = {
  id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', descricao: null, icone: 'moedas', cor: 'verde', isActive: true,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', usuariosCount: 3, documentosCount: 1250, siglaBloqueada: false, responsavel: null,
};

const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

function abrir(elemento: ReactElement, departamentos: Parameters<typeof perfilCom>[0] = [FIN, RH]): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{elemento}</QueryClientProvider>, comPerfil(perfilCom(departamentos)));
}
const grupo = (nome: string) => screen.getByRole('group', { name: nome });
const marcar = (nome: string, opcao: string) =>
  fireEvent.click(within(grupo(nome)).getByRole('radio', { name: opcao }));
const digitar = (rotulo: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });
const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const enviado = (metodo: 'post' | 'patch') => api[metodo].mock.calls[0]?.[1];

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'admin', role: 'ADMIN', accessToken: 't', departamentoAtivo: RH } },
    update,
  });
  api.post.mockResolvedValue({});
  api.patch.mockResolvedValue({});
});

describe('ícone e cor no cadastro', () => {
  it('should create with the chosen icon, found by its subject, and colour', async () => {
    abrir(<CreateDepartamentoDialog onClose={onClose} />);
    digitar(/^Nome/, 'Jurídico');
    digitar(/^Sigla/, 'JUR');
    digitar('Buscar ícone…', 'juridico');
    expect(within(grupo('Ícone')).getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Balança',
      'Martelo',
    ]);
    marcar('Ícone', 'Balança');
    marcar('Cor de destaque', 'Âmbar');
    clicar('Criar Departamento');

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(enviado('post')).toMatchObject({ nome: 'Jurídico', sigla: 'JUR', icone: 'balanca', cor: 'ambar' });
  });

  it('should start neutral and preview the choice, naming it', () => {
    abrir(<CreateDepartamentoDialog onClose={onClose} />);
    const previa = () => screen.getByRole('group', { name: 'Prévia' });
    expect(within(grupo('Ícone')).getByRole('radio', { name: 'Neutro' })).toBeChecked();
    expect(within(grupo('Cor de destaque')).getByRole('radio', { name: 'Neutra' })).toBeChecked();
    expect(previa().querySelector('[data-icone="neutro"][data-cor="neutra"]')).toBeInTheDocument();

    digitar(/^Nome/, 'Transportes');
    marcar('Ícone', 'Caminhão');
    marcar('Cor de destaque', 'Azul');

    expect(previa()).toHaveTextContent('Transportes');
    expect(previa()).toHaveTextContent('Caminhão, Azul');
    expect(previa().querySelector('[data-icone="caminhao"][data-cor="azul"]')).toBeInTheDocument();
  });

  it('should keep the choice while the search hides it, and not submit on Enter', () => {
    abrir(<CreateDepartamentoDialog onClose={onClose} />);
    marcar('Ícone', 'Caminhão');
    digitar('Buscar ícone…', 'xyz');

    expect(within(grupo('Ícone')).queryAllByRole('radio')).toEqual([]);
    expect(screen.getByText('Nenhum ícone encontrado.')).toBeInTheDocument();
    expect(fireEvent.keyDown(screen.getByLabelText('Buscar ícone…'), { key: 'Enter' })).toBe(false);
    digitar('Buscar ícone…', '');
    expect(within(grupo('Ícone')).getByRole('radio', { name: 'Caminhão' })).toBeChecked();
  });

  it('should show the current choice when editing and let it go back to neutral', async () => {
    abrir(<EditDepartamentoDialog departamento={FIN} onClose={onClose} />);
    expect(within(grupo('Ícone')).getByRole('radio', { name: 'Moedas' })).toBeChecked();
    expect(within(grupo('Cor de destaque')).getByRole('radio', { name: 'Verde' })).toBeChecked();

    marcar('Ícone', 'Neutro');
    marcar('Cor de destaque', 'Neutra');
    clicar('Salvar');

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(enviado('patch')).toMatchObject({ icone: null, cor: null });
    expect(update).toHaveBeenCalled(); // o nome, na sessão
  });

  it('should show the new icon to who already had the old one on screen', async () => {
    const Tarja = () => <output aria-label="Tarja">{useDepartmentDetails()(FIN.id)?.icone}</output>;
    // A janela também pede as pessoas que podem ser Responsável.
    api.get.mockImplementation(async (caminho: string) => (caminho === '/auth/me' ? perfilCom([FIN]) : []));
    abrir(
      <PerfilProvider inicial={null}>
        <Tarja />
        <EditDepartamentoDialog departamento={FIN} onClose={onClose} />
      </PerfilProvider>,
    );
    await waitFor(() => expect(screen.getByRole('status', { name: 'Tarja' })).toHaveTextContent('moedas'));

    api.get.mockImplementation(async (caminho: string) =>
      caminho === '/auth/me' ? perfilCom([{ ...FIN, icone: 'caminhao' }]) : [],
    );
    marcar('Ícone', 'Caminhão');
    clicar('Salvar');
    await waitFor(() => expect(screen.getByRole('status', { name: 'Tarja' })).toHaveTextContent('caminhao'));
  });
});

describe('inativar', () => {
  const pergunta = () => screen.queryByRole('dialog', { name: 'Inativar departamento?' });

  function inativar(departamentos = [FIN, RH]) {
    abrir(<EditDepartamentoDialog departamento={FIN} onClose={onClose} />, departamentos);
    fireEvent.click(screen.getByLabelText('Departamento ativo'));
    clicar('Salvar');
  }

  it('should first say what leaves the lists and how many documents', async () => {
    inativar();
    await waitFor(() => expect(pergunta()).toHaveAccessibleDescription(/1\.250 documentos que você pode ver/));
    expect(pergunta()).toHaveAccessibleDescription(/saem de todas as listas de trabalho/);
    expect(pergunta()).toHaveAccessibleDescription(/até ele ser reativado/);
    expect(api.patch).not.toHaveBeenCalled();

    clicar('Inativar');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(enviado('patch')).toMatchObject({ isActive: false });
  });

  it('should not say that a departamento is empty when there may be documents out of sight', async () => {
    abrir(<EditDepartamentoDialog departamento={{ ...FIN, documentosCount: 0 }} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('Departamento ativo'));
    clicar('Salvar');

    await waitFor(() => expect(pergunta()).toHaveAccessibleDescription(/nenhum documento que você possa ver/));
  });

  it('should go back to the form, as it was, when the answer is no', async () => {
    inativar();
    await waitFor(() => expect(pergunta()).toBeInTheDocument());
    fireEvent.click(within(pergunta() as HTMLElement).getByRole('button', { name: 'Cancelar' }));

    expect(pergunta()).not.toBeInTheDocument();
    expect(screen.getByLabelText('Departamento ativo')).not.toBeChecked();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('should keep the question open when the request fails', async () => {
    api.patch.mockRejectedValueOnce(new Error('Falha simulada'));
    inativar();
    await waitFor(() => expect(pergunta()).toBeInTheDocument());
    clicar('Inativar');

    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Inativar' })).toBeEnabled());
    expect(pergunta()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  const trabalhandoNele = () =>
    jest.mocked(useSession as jest.Mock).mockReturnValue({
      data: { user: { role: 'ADMIN', accessToken: 't', departamentoAtivo: FIN } },
      update,
    });

  it('should warn who is working in it that they will work in another one', async () => {
    trabalhandoNele();
    inativar();
    await waitFor(() => expect(pergunta()).toHaveAccessibleDescription(/você passa a trabalhar em outro/));
  });

  it('should not promise another one when it is the only one', async () => {
    trabalhandoNele();
    inativar([FIN]);
    await waitFor(() => expect(pergunta()).toHaveAccessibleDescription(/não há outro disponível/));
    expect(pergunta()).not.toHaveAccessibleDescription(/passa a trabalhar em outro/);
  });

  it('should not ask when an inactive one is only edited or is reactivated', async () => {
    abrir(<EditDepartamentoDialog departamento={{ ...FIN, isActive: false }} onClose={onClose} />);
    digitar(/^Nome/, 'Finanças');
    clicar('Salvar');

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(pergunta()).not.toBeInTheDocument();
  });
});

it('should list icon, sigla and the number of users and documents of each department', async () => {
  api.get.mockResolvedValue([FIN, { ...FIN, id: 'dept-rh', nome: 'RH', sigla: 'RH', icone: null, cor: null, usuariosCount: 0, documentosCount: 0 }]);
  abrir(<DepartamentoList />);

  const linha = await screen.findByRole('row', { name: /Financeiro/ });
  const valor = (nome: string) => {
    const indice = screen.getAllByRole('columnheader').findIndex((coluna) => coluna.textContent === nome);
    return within(linha).getAllByRole('cell')[indice];
  };
  expect(linha.querySelector('[data-icone="moedas"][data-cor="verde"]')).toBeInTheDocument();
  expect(valor('Sigla')).toHaveTextContent('FIN');
  expect(valor('Usuários')).toHaveTextContent('3');
  expect(valor('Documentos')).toHaveTextContent('1.250');
  expect(screen.getByRole('row', { name: /RH/ }).querySelector('[data-icone="neutro"]')).toBeInTheDocument();
});

describe('regras do departamento', () => {
  const BIA = { id: 'b7f1a1de-0000-4000-8000-0000000000b1', nome: 'Bia Souza', ativo: false };
  const listar = (departamento: DepartmentListItemDto) => {
    api.get.mockImplementation(async (caminho: string) => (caminho === '/departments' ? [departamento] : []));
    abrir(<DepartamentoList />);
  };
  const remover = async () => {
    const linha = await screen.findByRole('row', { name: /Financeiro/ });
    fireEvent.click(within(linha).getByRole('button', { name: 'Ações de Financeiro' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remover' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
  };
  const emUso = () =>
    api.delete.mockRejectedValue(
      new ApiError('Este departamento está em uso e não pode ser removido. Há: Arquivos.', 409, 'CONFLICT', {
        usos: ['ARQUIVOS'],
      }),
    );

  it('should show the Responsável in the list, saying when inactive', async () => {
    listar({ ...FIN, responsavel: BIA });
    expect(await screen.findByRole('row', { name: /Bia Souza \(inativo\)/ })).toBeInTheDocument();
  });

  it('should lock the sigla and say why, keeping the current Responsável', async () => {
    api.get.mockResolvedValue([]);
    abrir(<EditDepartamentoDialog departamento={{ ...FIN, siglaBloqueada: true, responsavel: BIA }} onClose={onClose} />);

    expect(screen.getByLabelText(/^Sigla/)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/^Sigla/)).toHaveAccessibleDescription(/já tem Arquivos/);
    expect(screen.getByText('Bia Souza (inativo)')).toBeInTheDocument();
  });

  it('should offer to inactivate when the removal is refused', async () => {
    emUso();
    listar(FIN);
    await remover();

    const recusa = await screen.findByRole('dialog', { name: 'Inativar em vez de remover?' });
    expect(recusa).toHaveAccessibleDescription(/Há: Arquivos/);
    fireEvent.click(within(recusa).getByRole('button', { name: 'Inativar' }));

    await waitFor(() => expect(api.patch).toHaveBeenCalled());
    expect(enviado('patch')).toEqual({ isActive: false });
  });

  it('should only explain when it is already inactive', async () => {
    emUso();
    listar({ ...FIN, isActive: false });
    await remover();

    const recusa = await screen.findByRole('dialog', { name: 'Não é possível remover' });
    expect(recusa).toHaveAccessibleDescription(/já está inativo/);
    expect(within(recusa).queryByRole('button', { name: 'Inativar' })).not.toBeInTheDocument();
  });
});
