import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, apiClient } from '@/lib/api-client';
import { CompanyPageClient } from './company-page-client';

let mockPermissoes: string[];
const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { accessToken: 't', role: 'VIEWER', permissoesDaEmpresa: mockPermissoes, modoUso: 'GED' } }, status: 'authenticated', update: jest.fn(),
  }),
}));
jest.mock('@/lib/api-client', () => ({
  ApiError: class extends Error {
    constructor(readonly statusCode: number) {
      super('erro da API');
    }
  },
  apiClient: { get: jest.fn(), put: jest.fn(), post: jest.fn() },
}));

const api = jest.mocked(apiClient);
const EMPRESA = {
  id: 'c1', cnpj: '12345678000190', razaoSocial: 'Exemplo Ltda.', nomeFantasia: 'Exemplo', nomeEmpresarial: null,
  inscricaoEstadual: null, matriz: true, dataAbertura: null, porte: null, naturezaJuridicaCodigo: null,
  naturezaJuridicaDescricao: null, situacaoCadastral: null, situacaoCadastralData: null,
};

let empresa: () => Promise<unknown>;

function abrir(aba: 'dados' | 'modo-uso' = 'dados'): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CompanyPageClient aba={aba} />
    </QueryClientProvider>,
  );
}

const razaoSocial = () => screen.findByRole('textbox', { name: /Razão Social/ });
const irParaModo = () => fireEvent.click(screen.getByRole('tab', { name: 'Modo de uso' }));
const avisoDeSaida = () => screen.queryByRole('dialog', { name: 'Sair sem salvar?' });

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissoes = ['EDITAR_CONFIGURACOES'];
  empresa = () => Promise.resolve(EMPRESA);
  api.get.mockImplementation((path) => (path === '/company' ? empresa() : Promise.resolve([])));
  api.put.mockImplementation((_path, body) => {
    const salva = { ...EMPRESA, ...(body as object) };
    empresa = () => Promise.resolve(salva);
    return Promise.resolve(salva);
  });
});

describe('CompanyPageClient', () => {
  it('should have one tab for the company data and one for the Modo de uso', async () => {
    abrir();

    expect(screen.getByRole('tab', { name: 'Dados da empresa' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Modo de uso' })).toHaveAttribute('href', '/admin/empresa?aba=modo-uso');
    expect(await razaoSocial()).toHaveValue('Exemplo Ltda.');
    for (const parte of ['Endereços', 'Telefones', 'E-mails', 'CNAEs']) {
      expect(screen.getByRole('heading', { name: parte })).toBeInTheDocument();
    }
    expect(screen.queryByText('Modo atual')).not.toBeInTheDocument();
  });

  it('should show only the Modo de uso in its tab', () => {
    abrir('modo-uso');

    expect(screen.getByText('Modo atual')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should show only the Modo de uso to who only exchanges it, without asking for the company data', () => {
    mockPermissoes = ['TROCAR_MODO_USO'];
    abrir('dados');

    expect(screen.getByText('Modo atual')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('should save what was typed and keep the rest', async () => {
    abrir();
    fireEvent.change(await razaoSocial(), { target: { value: 'Novo Nome S.A.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/company',
        expect.objectContaining({ razaoSocial: 'Novo Nome S.A.', cnpj: '12345678000190', nomeFantasia: 'Exemplo', porte: null }),
        { token: 't' },
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeEnabled());
    expect(await razaoSocial()).toHaveValue('Novo Nome S.A.');
    irParaModo();
    expect(avisoDeSaida()).not.toBeInTheDocument();
  });

  it('should ask before leaving the tab with typed data', async () => {
    abrir();
    fireEvent.change(await razaoSocial(), { target: { value: 'Pela metade' } });
    irParaModo();

    expect(avisoDeSaida()).toBeInTheDocument();
  });

  it('should ask only once with two forms being edited, and stop asking when both are undone', async () => {
    abrir();
    fireEvent.change(await razaoSocial(), { target: { value: 'Pela metade' } });
    const emails = within(screen.getByRole('heading', { name: 'E-mails' }).closest('section') as HTMLElement);
    fireEvent.click(emails.getByRole('button', { name: '+ Adicionar' }));
    fireEvent.change(await emails.findByRole('textbox'), { target: { value: 'a@b.com' } });
    irParaModo();
    expect(screen.getAllByRole('dialog', { name: 'Sair sem salvar?' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    fireEvent.change(await razaoSocial(), { target: { value: 'Exemplo Ltda.' } });
    irParaModo();
    expect(avisoDeSaida()).toBeInTheDocument(); // o e-mail continua pela metade

    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    fireEvent.click(emails.getByRole('button', { name: 'Cancelar' }));
    irParaModo();
    expect(avisoDeSaida()).not.toBeInTheDocument();
  });

  it('should offer the first registration only when there is really no company', async () => {
    empresa = () => Promise.reject(new (ApiError as unknown as new (code: number) => Error)(404));
    abrir();

    expect(await screen.findByRole('button', { name: 'Cadastrar empresa' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Endereços' })).not.toBeInTheDocument();
  });

  it('should not show an empty form over data that failed to load', async () => {
    empresa = () => Promise.reject(new Error('fora do ar'));
    abrir();

    expect(await screen.findByText(/Não foi possível carregar os dados da empresa/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
