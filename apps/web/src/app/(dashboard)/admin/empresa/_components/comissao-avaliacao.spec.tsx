import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { CompanyPageClient } from './company-page-client';

let mockPermissoes: string[];
let mockModo: 'RED' | 'GED';
const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { accessToken: 't', permissoesDaEmpresa: mockPermissoes, modoUso: mockModo } }, status: 'authenticated', update: jest.fn(),
  }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  ApiError: class extends Error {},
  apiClient: { get: jest.fn(), put: jest.fn(), post: jest.fn() },
}));

const { toast } = jest.requireMock<{ toast: { success: jest.Mock; error: jest.Mock } }>('sonner');
const api = jest.mocked(apiClient);
const ANA = { nome: 'Ana Souza', cargo: 'Arquivista' };
const PADRAO = { comissao: [], editalObrigatorio: true, editalPrazoDias: 30 };

let configuracao: () => Promise<unknown>;

function abrir(): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CompanyPageClient aba="comissao" />
    </QueryClientProvider>,
  );
}

const membro = (numero: number) => screen.findByRole('group', { name: `Membro ${numero}` });
const digitar = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } });
const adicionar = async () => fireEvent.click(await screen.findByRole('button', { name: 'Adicionar membro' }));
const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
const prazo = () => screen.findByRole('textbox', { name: 'Prazo do Edital, em dias' });

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissoes = ['EDITAR_CONFIGURACOES'];
  mockModo = 'GED';
  configuracao = () => Promise.resolve({ ...PADRAO, comissao: [ANA] });
  api.get.mockImplementation((path) => (path === '/company/avaliacao' ? configuracao() : Promise.resolve([])));
  api.put.mockImplementation((_path, body) => Promise.resolve(body));
});

describe('Comissão de avaliação', () => {
  it('should show the members and the Edital settings in their own tab', async () => {
    abrir();

    expect(screen.getByRole('tab', { name: 'Comissão de avaliação' })).toHaveAttribute('aria-selected', 'true');
    const ana = within(await membro(1));
    expect(ana.getByRole('textbox', { name: 'Nome' })).toHaveValue('Ana Souza');
    expect(ana.getByRole('textbox', { name: 'Cargo' })).toHaveValue('Arquivista');
    expect(screen.getByRole('checkbox', { name: 'Exigir Edital antes da Eliminação' })).toBeChecked();
    expect(await prazo()).toHaveValue('30');
  });

  it('should not exist in the RED', () => {
    mockModo = 'RED';
    abrir();

    expect(screen.queryByRole('tab', { name: 'Comissão de avaliação' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Dados da empresa' })).toHaveAttribute('aria-selected', 'true');
    expect(api.get).not.toHaveBeenCalledWith('/company/avaliacao', expect.anything());
  });

  it('should not ask the API for it when the person cannot edit the company', () => {
    mockPermissoes = ['TROCAR_MODO_USO'];
    abrir();

    expect(screen.getByText('Modo atual')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('should save members, Edital and deadline together, without spaces around the text', async () => {
    abrir();
    await adicionar();
    const novo = within(await membro(2));
    digitar(novo.getByRole('textbox', { name: 'Nome' }), '  Bruno Lima ');
    digitar(novo.getByRole('textbox', { name: 'Cargo' }), 'Advogado');
    digitar(await prazo(), '45');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Exigir Edital antes da Eliminação' }));
    salvar();

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/company/avaliacao',
        { comissao: [ANA, { nome: 'Bruno Lima', cargo: 'Advogado' }], editalObrigatorio: false, editalPrazoDias: 45 },
        { token: 't' },
      ),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Comissão de avaliação salva.'));
    fireEvent.click(screen.getByRole('tab', { name: 'Dados da empresa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should take a member out and say when there is none left', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Remover Ana Souza' }));

    expect(screen.getByText('Nenhum membro cadastrado.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar membro' })).toHaveFocus();
    salvar();
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/company/avaliacao', PADRAO, { token: 't' }));
  });

  it('should ask for the name and the cargo of each member', async () => {
    abrir();
    await adicionar();
    salvar();

    const novo = within(await membro(2));
    expect(await novo.findByText('Informe o nome')).toBeInTheDocument();
    expect(novo.getByText('Informe o cargo')).toBeInTheDocument();
    expect(novo.getByRole('textbox', { name: 'Nome' })).toBeInvalid();
    expect(api.put).not.toHaveBeenCalled();
  });

  it.each(['', '0', '1,5', '366', 'trinta'])('should refuse "%s" as the deadline', async (dias) => {
    abrir();
    digitar(await prazo(), dias);
    salvar();

    expect(await screen.findByText('Informe um número inteiro de 1 a 365')).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('should ask before leaving with typed data', async () => {
    abrir();
    digitar(await prazo(), '60');
    fireEvent.click(screen.getByRole('tab', { name: 'Modo de uso' }));

    expect(await screen.findByRole('dialog', { name: 'Sair sem salvar?' })).toBeInTheDocument();
  });

  it('should keep what was typed and say why when the API refuses', async () => {
    api.put.mockRejectedValue(new Error('Cadastre primeiro os dados da empresa'));
    abrir();
    digitar(await prazo(), '60');
    salvar();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cadastre primeiro os dados da empresa'));
    expect(await prazo()).toHaveValue('60');
  });

  it('should not show an empty form over settings that failed to load', async () => {
    configuracao = () => Promise.reject(new Error('fora do ar'));
    abrir();

    expect(await screen.findByText(/Não foi possível carregar a Comissão de avaliação/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
