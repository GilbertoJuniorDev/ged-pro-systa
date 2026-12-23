import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { LoginPageClient } from './login-page-client';

jest.mock('next-auth/react', () => ({ signIn: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
// O Logo busca a Aparência; aqui vale a marca padrão.
jest.mock('@/hooks/use-public-appearance', () => ({
  usePublicSystemAppearance: () => ({ data: undefined }),
  usePublicPortalAppearance: () => ({ data: undefined }),
}));

const get = jest.mocked(apiClient.get);

function abrir() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<LoginPageClient />, { wrapper });
}

const SELOS = /Repositório de Documentos|Gestão Documental/;

beforeEach(() => jest.resetAllMocks());

describe('selo do Modo de uso', () => {
  it.each([
    ['RED', 'Repositório de Documentos', 'Gestão Documental'],
    ['GED', 'Gestão Documental', 'Repositório de Documentos'],
  ])('should say, in modo %s, "%s"', async (modoUso, selo, outro) => {
    get.mockResolvedValue({ modoUso });
    abrir();

    expect((await screen.findAllByText(selo)).length).toBeGreaterThan(0);
    expect(screen.queryByText(outro)).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/public/modo-uso');
  });

  it.each([
    ['fails', () => Promise.reject(new Error('fora do ar'))],
    ['never answers', () => new Promise<never>(() => undefined)],
    ['answers something unknown', () => Promise.resolve({ modoUso: 'OUTRO' })],
  ])('should show the login without the selo when the API %s', async (_caso, resposta) => {
    get.mockImplementation(resposta);
    abrir();

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByText(SELOS)).not.toBeInTheDocument();
    expect(screen.getByLabelText('E-mail corporativo')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Entrar no sistema' })).toBeEnabled();
  });
});

it('should show the Systa footer, and nothing about what does not exist yet', () => {
  get.mockResolvedValue({ modoUso: 'GED' });
  abrir();

  expect(screen.getByText('© 2026 Systa Marketing e Tecnologia')).toBeInTheDocument();
  expect(screen.queryByText(/privacidade|termos de uso|verificação|duas etapas/i)).not.toBeInTheDocument();
});

it('should move the focus with the person between the login and the recovery', () => {
  get.mockResolvedValue({ modoUso: 'GED' });
  abrir();

  fireEvent.click(screen.getByRole('button', { name: 'Esqueceu a senha?' }));
  expect(screen.getByLabelText('E-mail cadastrado')).toHaveFocus();

  fireEvent.click(screen.getByRole('button', { name: 'Voltar para o login' }));
  expect(screen.getByRole('button', { name: 'Esqueceu a senha?' })).toHaveFocus();
});

it('should not tell whether the e-mail asked for recovery has an account', async () => {
  get.mockResolvedValue({ modoUso: 'GED' });
  jest.mocked(apiClient.post).mockResolvedValue(undefined);
  abrir();

  fireEvent.click(screen.getByRole('button', { name: 'Esqueceu a senha?' }));
  fireEvent.change(screen.getByLabelText('E-mail cadastrado'), { target: { value: 'ninguem@exemplo.invalid' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar link de recuperação' }));

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith(
      'Se o e-mail informado estiver cadastrado, você receberá as instruções em breve.',
    ),
  );
});
