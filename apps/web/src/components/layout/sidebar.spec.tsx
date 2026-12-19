import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { Sidebar } from './sidebar';

const mockStartNavigation = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: jest.fn(),
}));

jest.mock('@/providers/navigation-provider', () => ({
  useNavigation: () => ({ startNavigation: mockStartNavigation }),
}));

let mockUser: Record<string, unknown>;

jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: mockUser }, status: 'authenticated' }),
}));

jest.mock('./user-menu', () => ({
  UserMenu: () => <div data-testid="user-menu-mock" />,
}));

jest.mock('@/components/branding/logo', () => ({
  Logo: () => <span data-testid="logo-mock">Systa GED Pro</span>,
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: function MockLink({ children, onClick, ...props }: React.ComponentProps<'a'>) {
    return (
      <a
        {...props}
        onClick={(event) => {
          event.preventDefault();
          onClick?.(event);
        }}
      >
        {children}
      </a>
    );
  },
}));

const mockUsePathname = usePathname as jest.MockedFunction<typeof usePathname>;

/**
 * A barra de ícones e a completa ficam juntas no HTML, e o CSS mostra uma; aqui, sem CSS, as
 * duas contam. Só a de ícones tem botões de grupo com o nome puro, sem "Expandir".
 */
function rail() {
  const [icons] = screen.getAllByRole('navigation', { name: 'Principal' });
  return within(icons ?? document.body);
}

const defaultUser = {
  name: 'Test User',
  email: 'test@example.com',
  role: 'VIEWER',
};

describe('Sidebar', () => {
  beforeAll(() => {
    // O jsdom não tem matchMedia; a troca de largura se prova no Playwright.
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    });
  });

  beforeEach(() => {
    mockUser = { ...defaultUser, modulos: ['documentos'], modoUso: 'GED' };
  });

  it('should mark the current route link', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getByText('Dashboard').closest('a')).toHaveAttribute('aria-current', 'page');
  });

  describe('gaveta', () => {
    beforeEach(() => mockUsePathname.mockReturnValue('/'));

    it('should exist only when isOpen', () => {
      const { rerender } = render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      rerender(<Sidebar user={defaultUser} isOpen onClose={jest.fn()} />);
      expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    });

    it.each([
      ['the close button is clicked', () => fireEvent.click(screen.getByLabelText('Fechar menu'))],
      ['Esc is pressed', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
      [
        'an item is chosen',
        () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Acervo' })),
      ],
      [
        'the current page is chosen',
        () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Dashboard' })),
      ],
    ])('should call onClose when %s', (_case, act) => {
      const onClose = jest.fn();
      render(<Sidebar user={defaultUser} isOpen onClose={onClose} />);
      onClose.mockClear();

      act();

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should call onClose when the route changes by itself, as in the browser back button', () => {
      const onClose = jest.fn();
      const { rerender } = render(<Sidebar user={defaultUser} isOpen onClose={onClose} />);
      onClose.mockClear();

      mockUsePathname.mockReturnValue('/sobre');
      rerender(<Sidebar user={defaultUser} isOpen onClose={onClose} />);

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('barra de ícones', () => {
    it('should name every item and mark the current page', () => {
      mockUsePathname.mockReturnValue('/documents');
      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(rail().getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/');
      expect(rail().getByRole('link', { name: 'Acervo' })).toHaveAttribute('aria-current', 'page');
      for (const grupo of ['Gestão documental', 'Configurações']) {
        expect(rail().getByRole('button', { name: grupo })).toHaveAttribute('aria-expanded', 'false');
      }
    });

    it('should list the items of a group, with its own page first', () => {
      mockUsePathname.mockReturnValue('/sobre');
      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      fireEvent.click(rail().getByRole('button', { name: 'Configurações' }));

      const links = within(rail().getByRole('list', { name: 'Configurações' })).getAllByRole('link');
      expect(links[0]).toHaveAttribute('href', '/configuracoes');
      expect(links[0]).not.toHaveAttribute('aria-current');
      expect(links.at(-1)).toHaveAttribute('href', '/sobre');
      expect(links.at(-1)).toHaveAttribute('aria-current', 'page');
    });

    it('should close the group when an item is chosen', () => {
      mockUsePathname.mockReturnValue('/');
      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);
      fireEvent.click(rail().getByRole('button', { name: 'Gestão documental' }));

      fireEvent.click(rail().getByRole('link', { name: 'Transferências' }));

      expect(rail().queryByRole('list')).not.toBeInTheDocument();
    });
  });

  it('should open Portal in a new tab, close the drawer and show no loading', () => {
    mockUsePathname.mockReturnValue('/');
    const onClose = jest.fn();
    render(<Sidebar user={defaultUser} isOpen onClose={onClose} />);
    onClose.mockClear();

    mockStartNavigation.mockClear();
    const links = screen.getAllByRole('link', { name: 'Portal (abre em nova aba)' });
    expect(links).toHaveLength(3); // ícones, completa e gaveta
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/portal');
      expect(link).toHaveAttribute('target', '_blank');
    }
    fireEvent.click(links[2] as HTMLElement);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockStartNavigation).not.toHaveBeenCalled();
  });

  it('should leave Minha assinatura to the user menu', () => {
    mockUsePathname.mockReturnValue('/');
    render(<Sidebar user={{ ...defaultUser, role: 'SUPER_ADMIN' }} isOpen={false} onClose={jest.fn()} />);

    expect(screen.queryByText(/minha assinatura/i)).not.toBeInTheDocument();
  });

  it.each([
    ['/', 'Dashboard'],
    ['/documents', 'Acervo'],
    ['/documents/doc-1', 'Acervo'],
    ['/documents/lixeira', 'Acervo'],
    ['/documents/arquivos/arq-1', 'Arquivos'],
    ['/documents/upload', 'Protocolo'],
    ['/documents/transferencias', 'Transferências'],
    ['/documents/classificacao', 'Plano de Classificação'],
    ['/configuracoes', 'Configurações'],
    ['/admin/users/new', 'Usuários'],
    ['/admin/aparencia-sistema', 'Aparência'],
    ['/admin/aparencia-portal', 'Aparência'],
    ['/admin/sobre', 'Sobre'],
  ])('should mark a single item on %s: %s', (pathname, label) => {
    mockUser = { ...mockUser, role: 'ADMIN' };
    mockUsePathname.mockReturnValue(pathname);
    render(<Sidebar user={{ ...defaultUser, role: 'ADMIN' }} isOpen onClose={jest.fn()} />);

    const gaveta = within(screen.getByRole('dialog', { name: 'Menu' }));
    const marcados = gaveta.getAllByRole('link', { current: 'page' });
    expect(marcados.map((link) => link.textContent)).toEqual([label]);
  });

  it('should expand and collapse a group header without navigating', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const header = screen.getByLabelText('Expandir Gestão documental');
    expect(screen.getByText('Gestão documental').closest('a')).toBeNull();
    expect(header).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(header);

    expect(screen.getByLabelText('Recolher Gestão documental')).toHaveAttribute('aria-expanded', 'true');
  });

  it('should render the user menu in each fixed sidebar', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getAllByTestId('user-menu-mock')).toHaveLength(2);
  });

  describe('modo de uso', () => {
    const departamentos = [{ id: 'dep-1', nome: 'Financeiro' }];

    it('should show "Modo RED" in the department tarja when modo de uso is RED', () => {
      mockUser = { ...mockUser, modoUso: 'RED' };
      mockUsePathname.mockReturnValue('/');

      render(
        <Sidebar
          user={defaultUser}
          isOpen={false}
          onClose={jest.fn()}
          selectedDepartmentId="dep-1"
          departamentos={departamentos}
        />,
      );

      expect(screen.getByText('Financeiro')).toBeInTheDocument();
      expect(screen.getByText('Modo RED')).toBeInTheDocument();
    });

    it('should show "Modo GED" in the department tarja when modo de uso is GED', () => {
      mockUsePathname.mockReturnValue('/');

      render(
        <Sidebar
          user={defaultUser}
          isOpen={false}
          onClose={jest.fn()}
          selectedDepartmentId="dep-1"
          departamentos={departamentos}
        />,
      );

      expect(screen.getByText('Modo GED')).toBeInTheDocument();
    });
  });
});
