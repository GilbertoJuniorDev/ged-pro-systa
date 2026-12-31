import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { apiClient } from '@/lib/api-client';
import { ResetPasswordForm } from './reset-password-form';

const push = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { post: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, '', '/reset-password#token=token-do-email');
});

function preencher(nova: string, confirmacao: string) {
  render(<ResetPasswordForm />);
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: nova } });
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: confirmacao } });
  fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));
}

it('should offer the way back, and no form, when the link has no token', () => {
  window.history.replaceState(null, '', '/reset-password');
  render(<ResetPasswordForm />);

  expect(screen.getByText(/Link inválido ou expirado/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Voltar para o login' })).toHaveAttribute('href', '/login');
  expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
});

it('should save the new password with the token and go to the login', async () => {
  jest.mocked(apiClient.post).mockResolvedValue(undefined);
  preencher('Senha-Nova-1', 'Senha-Nova-1');

  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(apiClient.post).toHaveBeenCalledWith('/auth/reset-password', {
    token: 'token-do-email',
    newPassword: 'Senha-Nova-1',
  });
});

it('should take the token out of the address, and keep accepting the links sent before it came after the #', () => {
  for (const link of ['/reset-password#token=token-do-email', '/reset-password?token=token-do-email']) {
    window.history.replaceState(null, '', link);
    const { unmount } = render(<ResetPasswordForm />);

    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument();
    expect(window.location.href).toBe('http://localhost/reset-password');
    unmount();
  }
});

it('should tie the mismatch to the confirmation and send nothing', async () => {
  preencher('Senha-Nova-1', 'Outra-Senha-1');

  await waitFor(() =>
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveAccessibleDescription('As senhas não coincidem'),
  );
  expect(apiClient.post).not.toHaveBeenCalled();
});

it('should let a password manager offer and save the new password', () => {
  render(<ResetPasswordForm />);

  expect(screen.getByLabelText('Nova senha')).toHaveAttribute('autocomplete', 'new-password');
  expect(screen.getByLabelText('Confirmar nova senha')).toHaveAttribute('autocomplete', 'new-password');
});
