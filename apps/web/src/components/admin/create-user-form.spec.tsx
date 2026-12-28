import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { CreateUserForm } from './create-user-form';
import { useCreateUser } from '../../hooks/use-create-user';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
}));

jest.mock('next-auth/react', () => ({
  useSession: jest.fn().mockReturnValue({
    data: { user: { role: 'ADMIN', accessToken: 'test-token' } },
    status: 'authenticated',
  }),
}));

jest.mock('../../hooks/use-create-user', () => ({
  useCreateUser: jest.fn(),
}));

jest.mock('../../hooks/use-departments', () => ({
  useDepartments: jest.fn().mockReturnValue({ data: [{ id: 'rh', nome: 'RH', isActive: true }] }),
}));

jest.mock('../../hooks/use-perfis', () => ({
  usePerfis: jest.fn().mockReturnValue({
    data: [
      { id: 'auditor', nome: 'Auditor', escopo: 'EMPRESA', descricao: null, permissoes: ['CONSULTAR_AUDITORIA'] },
      { id: 'consulta', nome: 'Consulta', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR'] },
    ],
  }),
  useConcessao: jest.fn().mockReturnValue({ data: { empresa: {}, departamentos: {}, demaisDepartamentos: {} } }),
}));

const mockPush = jest.fn();
const mockMutateAsync = jest.fn();

function setup() {
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useCreateUser as jest.Mock).mockReturnValue({
    mutateAsync: mockMutateAsync,
    isPending: false,
  });
}

function fillValidForm(overrides?: Partial<{
  email: string; password: string; confirmPassword: string;
  nome: string; sobrenome: string; cpf: string;
}>) {
  const data = {
    email: 'ana@test.com',
    password: 'Password123',
    confirmPassword: 'Password123',
    nome: 'Ana',
    sobrenome: 'Souza',
    cpf: '52998224725',
    ...overrides,
  };

  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: data.email } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: data.password } });
  fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: data.confirmPassword } });
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: data.nome } });
  fireEvent.change(screen.getByLabelText('Sobrenome'), { target: { value: data.sobrenome } });
  fireEvent.change(screen.getByLabelText(/CPF/), { target: { value: data.cpf } });
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= jest.fn();
});

describe('CreateUserForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setup();
  });

  it('should render all user fields and pessoa fisica fields', () => {
    render(<CreateUserForm />);

    expect(screen.queryByLabelText('Nome completo')).not.toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirmar senha')).toBeInTheDocument();
    expect(screen.queryByLabelText('Função')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toBeInTheDocument();
    expect(screen.getByLabelText('Sobrenome')).toBeInTheDocument();
    expect(screen.getByLabelText(/CPF/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Data de nascimento')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Sexo')).not.toBeInTheDocument();
  });

  it('should call mutateAsync with full payload including pessoaFisica on valid submit', async () => {
    mockMutateAsync.mockResolvedValue({});
    render(<CreateUserForm />);
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({
        name: 'Ana Souza',
        email: 'ana@test.com',
        password: 'Password123',
        pessoaFisica: {
          nome: 'Ana',
          sobrenome: 'Souza',
          cpf: '52998224725',
        },
        perfilEmpresaId: null,
        departamentos: [],
      });
    });
  });

  it('should create a person with the perfis chosen', async () => {
    mockMutateAsync.mockResolvedValue({});
    render(<CreateUserForm />);
    fillValidForm();
    for (const [campo, perfil] of [['Perfil da empresa', 'Auditor'], ['RH', 'Consulta']]) {
      fireEvent.click(screen.getByLabelText(campo));
      fireEvent.click(screen.getByRole('option', { name: perfil }));
    }

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          perfilEmpresaId: 'auditor',
          departamentos: [{ departamentoId: 'rh', perfilId: 'consulta' }],
        }),
      ),
    );
  });

  it('should keep what was typed when the registration is refused', async () => {
    mockMutateAsync.mockRejectedValue(new Error('E-mail já cadastrado')); // o hook mostra o aviso
    render(<CreateUserForm />);
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: /criar usuário/i })).toBeEnabled());
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@test.com');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('should create a person without CPF', async () => {
    mockMutateAsync.mockResolvedValue({});
    render(<CreateUserForm />);
    fillValidForm({ cpf: '' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ pessoaFisica: { nome: 'Ana', sobrenome: 'Souza', cpf: null } }),
      ),
    );
  });

  it('should show validation error when the CPF check digits are wrong', async () => {
    render(<CreateUserForm />);
    fillValidForm({ cpf: '12345678901' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    expect(await screen.findByText('CPF inválido')).toBeInTheDocument();
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('should show validation error when passwords do not match', async () => {
    render(<CreateUserForm />);
    fillValidForm({ confirmPassword: 'DifferentPass' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(screen.getByText('As senhas não coincidem')).toBeInTheDocument();
    });
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('should show validation error when CPF has wrong format', async () => {
    render(<CreateUserForm />);
    fillValidForm({ cpf: '123' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(screen.getByText('CPF deve ter exatamente 11 dígitos numéricos')).toBeInTheDocument();
    });
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('should show validation error when CPF contains letters', async () => {
    render(<CreateUserForm />);
    fillValidForm({ cpf: '1234567890a' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(screen.getByText('CPF deve ter exatamente 11 dígitos numéricos')).toBeInTheDocument();
    });
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('should show validation error when nome has less than 2 characters', async () => {
    render(<CreateUserForm />);
    fillValidForm({ nome: 'A' });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(screen.getByText('Nome deve ter ao menos 2 caracteres')).toBeInTheDocument();
    });
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('should navigate to /admin/users after successful submission', async () => {
    mockMutateAsync.mockResolvedValue({});
    render(<CreateUserForm />);
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/admin/users');
    });
  });

  it('should render "Criando\u2026" label while isPending is true', () => {
    (useCreateUser as jest.Mock).mockReturnValue({
      mutateAsync: mockMutateAsync,
      isPending: true,
    });
    render(<CreateUserForm />);

    expect(screen.getByRole('button', { name: /criando…/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /criando…/i })).toBeDisabled();
  });

  it('should not submit when required pessoa fisica fields are empty', async () => {
    render(<CreateUserForm />);

    // Only fill access fields, skip pessoa fisica
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@test.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Password123' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'Password123' } });

    fireEvent.click(screen.getByRole('button', { name: /criar usuário/i }));

    await waitFor(() => {
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });
  });
});
