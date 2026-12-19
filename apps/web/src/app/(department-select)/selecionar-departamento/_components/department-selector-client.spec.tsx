import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { DepartmentSelectorClient } from './department-selector-client';

const push = jest.fn();
const update = jest.fn();

jest.mock('next-auth/react', () => ({ signOut: jest.fn(), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: jest.fn() }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));
jest.mock('@/components/branding/logo', () => ({ Logo: () => null }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ update } as never);
});

describe('DepartmentSelectorClient', () => {
  it('should enter the chosen department and offer no view without one', async () => {
    update.mockResolvedValue({ user: { selectedDepartmentId: RH.id } });
    render(<DepartmentSelectorClient departamentos={[FIN, RH]} canOpenSettings={false} name="Maria" />);

    expect(screen.queryByText(/visualização admin/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recursos Humanos' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    expect(update).toHaveBeenCalledWith({ selectedDepartmentId: RH.id });
  });

  it('should stay when the session refuses the department', async () => {
    update.mockResolvedValue({ user: { selectedDepartmentId: null } });
    render(<DepartmentSelectorClient departamentos={[FIN, RH]} canOpenSettings={false} name="Maria" />);
    fireEvent.click(screen.getByRole('button', { name: 'Financeiro' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  it('should tell a user without departments what to do, with a way out', () => {
    render(<DepartmentSelectorClient departamentos={[]} canOpenSettings={false} name="Maria" />);

    expect(screen.getByText(/Peça acesso a um administrador/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir Configurações' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/login' });
  });

  it('should take an administrator without departments to the registration', () => {
    render(<DepartmentSelectorClient departamentos={[]} canOpenSettings name="Admin" />);

    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute(
      'href',
      '/admin/departamentos',
    );
  });
});
