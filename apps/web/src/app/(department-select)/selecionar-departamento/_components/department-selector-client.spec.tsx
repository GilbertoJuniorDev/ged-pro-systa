import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { SelectableDepartment } from './department-cards';
import { DepartmentSelectorClient } from './department-selector-client';

const push = jest.fn();
const refresh = jest.fn();
const update = jest.fn();

jest.mock('next-auth/react', () => ({ signOut: jest.fn(), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));
jest.mock('@/components/branding/logo', () => ({ Logo: () => null }));

const FIN = { id: 'dept-fin', nome: 'Financeiro', sigla: 'FIN', icone: 'calculadora', cor: 'verde' } as const;
const RH = { id: 'dept-rh', nome: 'Recursos Humanos', sigla: 'RH', icone: null, cor: null };

const NOMES = ['Compras', 'Contabilidade', 'Diretoria', 'Jurídico', 'Logística', 'Marketing', 'Ouvidoria', 'Produção', 'Tecnologia'];
const muitos = (quantos: number) =>
  NOMES.slice(0, quantos).map((nome, i) => ({ id: `d${i}`, nome, sigla: `S${i}`, icone: null, cor: null }));

function abrir(departamentos: readonly SelectableDepartment[]) {
  render(<DepartmentSelectorClient departamentos={departamentos} semDepartamento="PEDIR_ACESSO" name="Maria" />);
}
const cartoes = () => screen.queryAllByRole('listitem').map((item) => within(item).getByRole('button'));

beforeEach(() => {
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue({ update });
});

describe('DepartmentSelectorClient', () => {
  it('should enter the chosen department and offer no view without one', async () => {
    update.mockResolvedValue({ user: { departamentoAtivo: { id: RH.id, nome: RH.nome } } });
    render(<DepartmentSelectorClient departamentos={[FIN, RH]} semDepartamento="PEDIR_ACESSO" name="Maria" />);

    expect(screen.queryByText(/visualização admin/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recursos Humanos' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    expect(update).toHaveBeenCalledWith({ selectedDepartmentId: RH.id });
  });

  it('should stay when the session refuses the department', async () => {
    update.mockResolvedValue({ user: { departamentoAtivo: null } });
    render(<DepartmentSelectorClient departamentos={[FIN, RH]} semDepartamento="PEDIR_ACESSO" name="Maria" />);
    fireEvent.click(screen.getByRole('button', { name: 'Financeiro' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ['ask for another', [FIN], /o departamento foi desativado ou o seu acesso a ele mudou\. Escolha outro para continuar\.$/],
    ['only say why, with none left', [], /o departamento foi desativado ou o seu acesso a ele mudou\.$/],
  ])('should tell who was working in a departamento that is no longer allowed, and %s', (_caso, restantes, texto) => {
    render(
      <DepartmentSelectorClient departamentos={restantes} perdido="Recursos Humanos" semDepartamento="PEDIR_ACESSO" name="Maria" />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Você não pode mais trabalhar em Recursos Humanos');
    expect(screen.getByRole('alert')).toHaveTextContent(texto);
  });

  it('should say nothing of it to who comes to choose', () => {
    abrir([FIN, RH]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should tell a user without departments what to do, with a way out', () => {
    render(<DepartmentSelectorClient departamentos={[]} semDepartamento="PEDIR_ACESSO" name="Maria" />);

    expect(screen.getByText(/Peça acesso a um administrador/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir Configurações' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/login' });
  });

  it('should take an administrator without departments to the registration', () => {
    render(<DepartmentSelectorClient departamentos={[]} semDepartamento="NENHUM_NO_SISTEMA" name="Admin" />);

    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute(
      'href',
      '/admin/departamentos',
    );
  });

  it('should take who only has a perfil da empresa to the Configurações, and say how to work', () => {
    render(<DepartmentSelectorClient departamentos={[]} semDepartamento="SO_CONFIGURACOES" name="Dora" />);

    expect(screen.getByText(/Você não tem perfil em nenhum departamento ativo/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir Configurações' })).toHaveAttribute('href', '/configuracoes');
  });

  it('should offer another try, and not say that there is no departamento, when the API does not answer', () => {
    render(<DepartmentSelectorClient departamentos={null} semDepartamento="PEDIR_ACESSO" name="Maria" />);

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar os seus departamentos.');
    expect(screen.queryByText(/[Nn]enhum departamento|Não há departamento/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('should identify each department by name, with its icon, colour and sigla', () => {
    abrir([FIN, RH]);
    const [fin, rh] = cartoes();

    expect(fin).toHaveAccessibleName('Financeiro');
    expect(fin).toHaveAccessibleDescription('FIN');
    expect(fin?.querySelector('[data-icone="calculadora"][data-cor="verde"]')).toBeInTheDocument();
    expect(rh).toHaveAccessibleName('Recursos Humanos');
    expect(rh?.querySelector('[data-icone="neutro"][data-cor="neutra"]')).toBeInTheDocument();
  });

  it('should offer the search only with more than 8 departments', () => {
    abrir(muitos(8));
    expect(cartoes()).toHaveLength(8);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should search by name or sigla, ignoring accents, and say when nothing is found', () => {
    abrir(muitos(9));
    const buscar = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

    buscar('juri');
    expect(cartoes().map((cartao) => cartao.textContent)).toEqual([expect.stringContaining('Jurídico')]);
    buscar('s4');
    expect(cartoes().map((cartao) => cartao.textContent)).toEqual([expect.stringContaining('Logística')]);
    buscar('xyz');
    expect(cartoes()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum departamento encontrado');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(cartoes()).toHaveLength(9);
  });
});
