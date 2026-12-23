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
  fireEvent.click(screen.getByRole('button', { name: 'Entrar no Sistema' }));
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
