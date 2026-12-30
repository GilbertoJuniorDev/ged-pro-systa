import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { UserDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { UserDetailClient } from './user-detail-client';

const mockRefresh = jest.fn();
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));

const api = jest.mocked(apiClient);
const update = jest.fn();
const ANA: UserDto = {
  id: 'ana', name: 'Ana', email: 'ana@ged.local', superAdmin: false, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  convite: null, ultimoAcessoEm: null, perfilEmpresa: null, departamentos: [{ departamentoId: 'rh', perfil: { id: 'consulta', nome: 'Consulta' } }],
};

const PERFIS = [
  { id: 'consulta', nome: 'Consulta', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR'] },
  { id: 'gestor', nome: 'Gestor', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR', 'EXCLUIR'] },
];
const RESPOSTAS: Readonly<Record<string, unknown>> = {
  '/perfis': PERFIS,
  '/perfis/concessao': { empresa: {}, departamentos: {}, demaisDepartamentos: {} },
  '/departments': [{ id: 'rh', nome: 'RH', isActive: true }],
};

function abrirAba(aba: string, quemEntrou: string, respostas = RESPOSTAS, user = ANA): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: quemEntrou, superAdmin: true, accessToken: 't' } },
    update,
  });
  api.get.mockImplementation((caminho: string) => Promise.resolve(respostas[caminho] ?? null));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UserDetailClient user={user} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: aba }));
}

beforeEach(() => jest.resetAllMocks());
beforeAll(() => {
  Element.prototype.scrollIntoView ??= jest.fn();
});

it('should let the signed-in person change their own name, but not deactivate themselves', async () => {
  api.patch.mockResolvedValue({ ...ANA, name: 'Ana Souza' });
  abrirAba('Credenciais', 'ana');

  expect(screen.getByRole('button', { name: 'Desativar' })).toBeDisabled();
  expect(screen.getByText('Você não pode desativar o próprio usuário.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana Souza' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith({ name: 'Ana Souza' }));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled()); // título da página e menu do nome
});

it('should refuse a name longer than 120 characters', async () => {
  abrirAba('Credenciais', 'ana');

  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'a'.repeat(121) } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

  expect(await screen.findByText('O nome completo pode ter até 120 caracteres')).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
});

it.each([
  ['com', { id: 'p1', userId: 'ana', nome: 'Ana', sobrenome: 'Souza', cpf: null }],
  ['sem', null],
])('should ask for the dados pessoais only, never endereço or telefone (%s dados gravados)', async (_, pessoa) => {
  abrirAba('Pessoa Física (Dados)', 'outra-pessoa', { ...RESPOSTAS, '/users/ana/physical-person': pessoa });

  expect(await screen.findByRole('heading', { name: 'Dados Pessoais' })).toBeInTheDocument();
  expect(screen.queryByText(/endereço|telefone/i)).not.toBeInTheDocument();
  expect(api.get.mock.calls.map(([caminho]) => caminho)).toEqual(['/users/ana/physical-person']);
});

it('should keep deactivating somebody else available', () => {
  abrirAba('Credenciais', 'outra-pessoa');
  expect(screen.getByRole('button', { name: 'Desativar' })).toBeEnabled();
});

it('should not deactivate who has a permission the signed-in person lacks, and say why', async () => {
  abrirAba('Credenciais', 'outra-pessoa', {
    '/perfis/concessao': {
      empresa: {}, departamentos: {}, demaisDepartamentos: { consulta: ['BAIXAR', 'ACESSAR_SIGILOSOS'] },
    },
  });

  expect(await screen.findByText(/Só age nesta conta.*Você não tem "Baixar"\./)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Desativar' })).toBeDisabled();
});

it('should change the perfil of somebody else, sending only the perfis', async () => {
  api.patch.mockResolvedValue(ANA);
  abrirAba('Perfis', 'outra-pessoa');
  const salvar = await screen.findByRole('button', { name: 'Salvar perfis' });
  expect(salvar).toBeDisabled();

  fireEvent.click(await screen.findByRole('button', { name: 'RH' }));
  fireEvent.click(screen.getByRole('option', { name: 'Gestor' }));
  await waitFor(() => expect(salvar).toBeEnabled());
  fireEvent.click(salvar);

  await waitFor(() =>
    expect(api.patch).toHaveBeenCalledWith(
      '/users/ana',
      { perfilEmpresaId: null, departamentos: [{ departamentoId: 'rh', perfilId: 'gestor' }] },
      { token: 't' },
    ),
  );
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
});

it('should show the own perfis, with why they cannot be changed', async () => {
  abrirAba('Perfis', 'ana');
  expect(await screen.findByText(/Ninguém altera os próprios perfis/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'RH' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Salvar perfis' })).not.toBeInTheDocument();
});

it('should send the Convite again to who has not accepted it, and read the person again', async () => {
  const convite = { enviado: true, vencido: false, expiraEm: '2027-01-05T12:00:00Z' };
  const pendente = { ...ANA, convite };
  api.post.mockResolvedValue(pendente);
  abrirAba('Credenciais', 'outra-pessoa', RESPOSTAS, pendente);

  expect(screen.getByText('Convite pendente')).toBeInTheDocument();
  expect(screen.getByText('Vence em 05/01/2027')).toBeInTheDocument();
  expect(screen.queryByLabelText(/senha/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reenviar Convite' }));

  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(api.post).toHaveBeenCalledWith('/users/ana/convite', undefined, { token: 't' });
});
