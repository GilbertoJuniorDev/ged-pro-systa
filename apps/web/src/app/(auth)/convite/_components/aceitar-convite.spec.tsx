import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { apiClient, ApiError } from '@/lib/api-client';
import { AceitarConvite } from './aceitar-convite';

const push = jest.fn();

jest.mock('next-auth/react', () => ({ signOut: jest.fn(), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { post: jest.fn() },
}));

const post = jest.mocked(apiClient.post);
const CODIGO = 'a1'.repeat(32);

function abrir({ codigo = CODIGO, sessao = null }: { codigo?: string; sessao?: object | null } = {}) {
  window.history.replaceState(null, '', codigo === '' ? '/convite' : `/convite#codigo=${codigo}`);
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: sessao });
  render(
    <StrictMode>
      <AceitarConvite />
    </StrictMode>,
  );
}

/** O que a API responde a cada pedido. */
const api = (respostas: Readonly<Record<string, () => Promise<unknown>>>) =>
  post.mockImplementation((caminho) => respostas[caminho]?.() ?? Promise.reject(new Error(caminho)));
const situacao = (valor: string) => ({ '/convites/verificar': () => Promise.resolve({ situacao: valor }) });

async function criarSenha(senha: string, confirmacao = senha) {
  fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: confirmacao } });
  fireEvent.click(screen.getByRole('button', { name: 'Criar senha' }));
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(signOut as jest.Mock).mockResolvedValue(undefined);
});

it('should take the code out of the address, send it only in the body and go to the login', async () => {
  api({ ...situacao('VALIDO'), '/convites/aceitar': () => Promise.resolve(undefined) });
  abrir();
  await criarSenha('Minha-Senha-1');

  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(window.location.href).toMatch(/\/convite$/);
  expect(post).toHaveBeenCalledWith('/convites/verificar', { codigo: CODIGO });
  expect(post).toHaveBeenLastCalledWith('/convites/aceitar', { codigo: CODIGO, senha: 'Minha-Senha-1' });
  expect(signOut).not.toHaveBeenCalled();
});

it.each([
  ['VENCIDO', 'Este Convite venceu', /Peça outro Convite a quem cuida dos usuários/],
  ['USADO', 'Este Convite já foi usado', /Entre com a senha que você criou/],
  ['INVALIDO', 'Este Convite não vale', /Peça outro Convite a quem cuida dos usuários/],
])('should say what to do with a link that is %s, without asking for a password', async (valor, titulo, orientacao) => {
  api(situacao(valor));
  abrir();

  expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
  expect(screen.getByText(orientacao)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Voltar para o login' })).toHaveAttribute('href', '/login');
  expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
});

it('should say that a link without a code does not serve, without asking the API', async () => {
  abrir({ codigo: '' });

  expect(await screen.findByRole('heading', { name: 'Este Convite não vale' })).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('should say what happened when the Convite stops being valid while the password is typed', async () => {
  api({
    ...situacao('VALIDO'),
    '/convites/aceitar': () => Promise.reject(new ApiError('Usado', 400, 'BADREQUEST', { situacao: 'USADO' })),
  });
  abrir();
  await criarSenha('Minha-Senha-1');

  expect(await screen.findByRole('heading', { name: 'Este Convite já foi usado' })).toBeInTheDocument();
  expect(push).not.toHaveBeenCalled();
});

it('should let the person try again when the system does not answer', async () => {
  api({ '/convites/verificar': () => Promise.reject(new TypeError('Failed to fetch')) });
  abrir();
  const tentar = await screen.findByRole('button', { name: 'Tentar de novo' });
  expect(screen.queryByText(/Convite não vale/)).not.toBeInTheDocument();

  api({ ...situacao('VALIDO'), '/convites/aceitar': () => Promise.reject(new TypeError('Failed to fetch')) });
  fireEvent.click(tentar);
  await criarSenha('Minha-Senha-1');

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('não respondeu')));
  expect(screen.getByLabelText('Nova senha')).toHaveValue('Minha-Senha-1');
});

it('should check the password before sending it', async () => {
  api(situacao('VALIDO'));
  abrir();
  await criarSenha('semmaiuscula1', 'outra');

  expect(await screen.findByText(/1 letra maiúscula, 1 minúscula e 1 número/)).toBeInTheDocument();
  expect(screen.getByLabelText('Confirmar nova senha')).toHaveAccessibleDescription('As senhas não coincidem');
  expect(post).not.toHaveBeenCalledWith('/convites/aceitar', expect.anything());
});

it('should warn that someone else is signed in, and end that session only after the password is created', async () => {
  api({ ...situacao('VALIDO'), '/convites/aceitar': () => Promise.resolve(undefined) });
  abrir({ sessao: { user: { name: 'Ada Lima' } } });
  expect(await screen.findByText(/Ada Lima está com a sessão aberta/)).toBeInTheDocument();
  expect(signOut).not.toHaveBeenCalled();

  await criarSenha('Minha-Senha-1');

  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(signOut).toHaveBeenCalledWith({ redirect: false });
});

it('should read another link pasted in the same tab', async () => {
  api(situacao('VENCIDO'));
  abrir();
  await screen.findByRole('heading', { name: 'Este Convite venceu' });

  api(situacao('VALIDO'));
  act(() => {
    window.location.hash = `codigo=${'b2'.repeat(32)}`;
  });

  expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith('/convites/verificar', { codigo: 'b2'.repeat(32) });
});
