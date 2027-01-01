import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ItemGestaoDto, ListagemResumoDto } from '@ged/types';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { abrirTela, item, pagina, pedidos } from '../../../../../../test/gestao-documental';
import { EliminacaoPageClient } from './eliminacao-page-client';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('next-auth/react', () => ({
  useSession: () => jest.requireActual<{ SESSAO: unknown }>('../../../../../../test/gestao-documental').SESSAO,
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = jest.mocked(apiClient);
const LISTAGEM: ListagemResumoDto = {
  id: 'lst-3', numero: '03/2026', status: 'EM_EDITAL', itens: 2, documentos: 358, montadaPorNome: 'Ana Reis',
  montadaEm: '2026-03-01T12:00:00Z',
};
let itens: readonly ItemGestaoDto[];

beforeEach(() => {
  jest.clearAllMocks();
  itens = [item('Notas 2018', { documentos: 310 }), item('Processo', { impedimento: 'GUARDA_ITENS_SEM_ACESSO' })];
  api.get.mockImplementation((path) =>
    Promise.resolve(
      path.startsWith('/eliminacao/itens?') ? pagina(itens) : { data: [LISTAGEM], total: 1, page: 1, limit: 10 },
    ),
  );
  api.post.mockResolvedValue({ ...LISTAGEM, id: 'lst-4', numero: '04/2026' });
});

const linha = (nome: string) => screen.findByRole('row', { name: new RegExp(nome) });

it('should assemble a Listagem with the chosen items and open it', async () => {
  abrirTela(<EliminacaoPageClient />);
  fireEvent.click(within(await linha('Notas 2018')).getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Montar Listagem' }));
  const janela = within(screen.getByRole('dialog', { name: 'Montar a Listagem de eliminação?' }));
  expect(janela.getByText(/Nada é apagado agora/)).toBeInTheDocument();
  fireEvent.click(janela.getByRole('button', { name: 'Montar Listagem' }));

  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/eliminacao/listagens',
      { departamentoId: 'dept-fin', itens: [{ tipo: 'DOSSIE', id: 'id-Notas 2018' }] },
      { token: 't' },
    ),
  );
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/documents/eliminacao/lst-4'));
  expect(toast.success).toHaveBeenCalledWith('Listagem 04/2026 montada');
});

it('should not let a Dossiê with documents out of reach enter, without telling which or how many', async () => {
  abrirTela(<EliminacaoPageClient />);

  const processo = await linha('Processo');
  expect(within(processo).getByRole('checkbox')).toBeDisabled();
  expect(processo).toHaveTextContent('Este Dossiê guarda itens a que você não tem acesso.');
});

it('should keep the selection when the API refuses to assemble', async () => {
  api.post.mockRejectedValue(new Error('"Notas 2018" já está em outra Listagem'));
  abrirTela(<EliminacaoPageClient />);
  fireEvent.click(within(await linha('Notas 2018')).getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Montar Listagem' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Montar Listagem' }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('"Notas 2018" já está em outra Listagem'));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(mockPush).not.toHaveBeenCalled();
});

it('should list the Listagens of the active departamento, each one leading to its detail', async () => {
  abrirTela(<EliminacaoPageClient />);

  const listagem = await linha('03/2026');
  expect(listagem).toHaveTextContent('Em Edital');
  expect(listagem).toHaveTextContent('358 documentos');
  expect(listagem).toHaveTextContent('Ana Reis');
  expect(within(listagem).getByRole('link', { name: /03\/2026/ })).toHaveAttribute('href', '/documents/eliminacao/lst-3');
  expect(pedidos(api.get as jest.Mock, '/eliminacao/listagens')).toEqual([{ departamentoId: 'dept-fin', page: '1', limit: '10' }]);
});

it('should show only the Listagens to who approves and does not assemble', async () => {
  abrirTela(<EliminacaoPageClient />, ['VISUALIZAR', 'APROVAR_ELIMINACAO']);

  await linha('03/2026');
  expect(screen.queryByRole('button', { name: 'Montar Listagem' })).not.toBeInTheDocument();
  expect(pedidos(api.get as jest.Mock, '/eliminacao/itens')).toEqual([]);
});

it('should tell who has neither permission, without asking the API', () => {
  abrirTela(<EliminacaoPageClient />, ['VISUALIZAR', 'TRANSFERIR_RECOLHER']);

  expect(screen.getByText('Você não tem permissão para montar nem aprovar Listagens de eliminação.')).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
});
