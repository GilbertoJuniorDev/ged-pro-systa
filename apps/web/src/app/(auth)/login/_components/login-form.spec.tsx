import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signIn } from 'next-auth/react';
import { toast } from 'sonner';
import { rememberDepartment, rememberedDepartmentOf } from '@/lib/last-department';
import { LoginForm } from './login-form';

const push = jest.fn();

jest.mock('next-auth/react', () => ({ signIn: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

function entrar() {
  render(<LoginForm onForgotPassword={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('E-mail corporativo'), { target: { value: 'maria@ged.local' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Senha-2026!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar no sistema' }));
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
});

it('should tell the session the last department used here and go straight to the system', async () => {
  jest.mocked(signIn as jest.Mock).mockResolvedValue({ ok: true });
  rememberDepartment('maria', 'dept-rh');
  entrar();

  await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
  const [, credenciais] = jest.mocked(signIn as jest.Mock).mock.calls[0];
  expect(rememberedDepartmentOf(credenciais.lastDepartments, 'maria')).toBe('dept-rh');
});

it('should stay on the login when the credentials are refused', async () => {
  jest.mocked(signIn as jest.Mock).mockResolvedValue({ error: 'CredentialsSignin' });
  entrar();

  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(push).not.toHaveBeenCalled();
});

it.each([
  ['the credentials were refused', () => Promise.resolve({ error: 'CredentialsSignin', code: 'credentials' }), /^Credenciais inválidas/],
  ['the API is down', () => Promise.resolve({ error: 'CredentialsSignin', code: 'indisponivel' }), /o sistema não respondeu/],
  ['there were too many attempts', () => Promise.resolve({ error: 'CredentialsSignin', code: 'tentativas' }), /^Muitas tentativas/],
  ['the web server is down', () => Promise.reject(new TypeError('Failed to fetch')), /o sistema não respondeu/],
])('should say that %s', async (_caso, resposta, mensagem) => {
  jest.mocked(signIn as jest.Mock).mockImplementation(resposta);
  entrar();

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(mensagem)));
  expect(push).not.toHaveBeenCalled();
});

it('should show a generic e-mail example and let a password manager fill both fields', () => {
  render(<LoginForm onForgotPassword={jest.fn()} />);

  const email = screen.getByLabelText('E-mail corporativo');
  expect(email).toHaveAttribute('placeholder', 'seu@email.com.br');
  expect(email).toHaveAttribute('autocomplete', 'username');
  expect(screen.getByLabelText('Senha')).toHaveAttribute('autocomplete', 'current-password');
});

it('should tie each validation message to its field', async () => {
  render(<LoginForm onForgotPassword={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Entrar no sistema' }));

  const email = screen.getByLabelText('E-mail corporativo');
  await waitFor(() => expect(email).toHaveAccessibleDescription('E-mail inválido'));
  expect(email).toBeInvalid();
  expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('A senha deve ter pelo menos 8 caracteres');
  expect(signIn).not.toHaveBeenCalled();
});

it('should show and hide the password without leaving the form', () => {
  render(<LoginForm onForgotPassword={jest.fn()} />);
  const senha = screen.getByLabelText('Senha');

  fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
  expect(senha).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
  expect(senha).toHaveAttribute('type', 'password');
});

it('should send "Lembrar de mim" as chosen', async () => {
  jest.mocked(signIn as jest.Mock).mockResolvedValue({ ok: true });
  render(<LoginForm onForgotPassword={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('E-mail corporativo'), { target: { value: 'maria@ged.local' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Senha-2026!' } });
  fireEvent.click(screen.getByLabelText('Lembrar de mim neste dispositivo'));
  fireEvent.click(screen.getByRole('button', { name: 'Entrar no sistema' }));

  await waitFor(() => expect(signIn).toHaveBeenCalled());
  expect(jest.mocked(signIn as jest.Mock).mock.calls[0][1]).toMatchObject({ rememberMe: 'true' });
});
