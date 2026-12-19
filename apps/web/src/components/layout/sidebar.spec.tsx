import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { Sidebar } from './sidebar';

jest.mock('next/navigation', () => ({
  usePathname: jest.fn(),
}));

jest.mock('@/providers/navigation-provider', () => ({
  useNavigation: () => ({ startNavigation: jest.fn() }),
}));

let mockPermissoes: readonly string[] = [];

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({
    hasModuleAccess: () => true,
    hasPermission: (nome: string) => mockPermissoes.includes(nome),
  }),
}));

let mockModoUso: 'RED' | 'GED' = 'GED';

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => ({
    modoUso: mockModoUso,
    isRed: mockModoUso === 'RED',
    isGed: mockModoUso === 'GED',
    permite: (modos?: string | readonly string[]) =>
      modos == null || (Array.isArray(modos) ? modos.includes(mockModoUso) : modos === mockModoUso),
  }),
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
  role: 'USER',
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
    mockModoUso = 'GED';
    mockPermissoes = [];
  });

  describe('Lixeira', () => {
    it('should show Lixeira in Acervo to who can exclude documents', () => {
      mockPermissoes = ['DOCUMENTS_DELETE'];
      mockUsePathname.mockReturnValue('/documents/lixeira');

      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(screen.getByText('Lixeira').closest('a')).toHaveAttribute('href', '/documents/lixeira');
    });

    it('should hide Lixeira without the permission to exclude documents', () => {
      mockUsePathname.mockReturnValue('/documents');

      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(screen.queryByText('Lixeira')).not.toBeInTheDocument();
    });
  });

  describe('Exclusões pendentes', () => {
    it('should show it in GED to who can approve exclusões', () => {
      mockPermissoes = ['DOCUMENTS_APPROVE_DELETE'];
      mockUsePathname.mockReturnValue('/documents/exclusoes-pendentes');

      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(screen.getByText('Exclusões pendentes').closest('a')).toHaveAttribute(
        'href',
        '/documents/exclusoes-pendentes',
      );
    });

    it('should hide it in RED and without the permission to approve exclusões', () => {
      mockUsePathname.mockReturnValue('/documents');
      mockPermissoes = ['DOCUMENTS_DELETE'];
      const { unmount } = render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);
      expect(screen.queryByText('Exclusões pendentes')).not.toBeInTheDocument();
      unmount();

      mockModoUso = 'RED';
      mockPermissoes = ['DOCUMENTS_APPROVE_DELETE'];
      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);
      expect(screen.queryByText('Exclusões pendentes')).not.toBeInTheDocument();
    });
  });

  it('should render all navigation links', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Acervo')).toBeInTheDocument();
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
        () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Sobre' })),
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
      mockUsePathname.mockReturnValue('/sobre');
      render(<Sidebar user={{ ...defaultUser, role: 'SUPER_ADMIN' }} isOpen={false} onClose={jest.fn()} />);

      expect(rail().getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/');
      expect(rail().getByRole('link', { name: 'Sobre' })).toHaveAttribute('aria-current', 'page');
      for (const grupo of ['Acervo', 'Gestão documental', 'Setup']) {
        expect(rail().getByRole('button', { name: grupo })).toHaveAttribute('aria-expanded', 'false');
      }
    });

    it('should list the items of a group, with its own page first', () => {
      mockUsePathname.mockReturnValue('/admin/users');
      render(<Sidebar user={{ ...defaultUser, role: 'ADMIN' }} isOpen={false} onClose={jest.fn()} />);

      fireEvent.click(rail().getByRole('button', { name: 'Setup' }));

      const links = within(rail().getByRole('list', { name: 'Setup' })).getAllByRole('link');
      expect(links[0]).toHaveAttribute('href', '/admin/settings');
      expect(links[0]).not.toHaveAttribute('aria-current');
      expect(links[1]).toHaveAttribute('href', '/admin/users');
      expect(links[1]).toHaveAttribute('aria-current', 'page');
    });

    it('should close the group when an item is chosen', () => {
      mockUsePathname.mockReturnValue('/');
      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);
      fireEvent.click(rail().getByRole('button', { name: 'Acervo' }));

      fireEvent.click(rail().getByRole('link', { name: 'Arquivos' }));

      expect(rail().queryByRole('list')).not.toBeInTheDocument();
    });
  });

  it('should leave Minha assinatura to the user menu', () => {
    mockUsePathname.mockReturnValue('/');
    render(<Sidebar user={{ ...defaultUser, role: 'SUPER_ADMIN' }} isOpen={false} onClose={jest.fn()} />);

    expect(screen.queryByText(/minha assinatura/i)).not.toBeInTheDocument();
  });

  it('should render Explorador as an active child link when on /documents', () => {
    mockUsePathname.mockReturnValue('/documents');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const inventarioLink = screen.getByText('Explorador').closest('a');
    expect(inventarioLink).toHaveAttribute('href', '/documents');
    expect(inventarioLink).toHaveAttribute('aria-current', 'page');
  });

  it('should render Acervo as a non-navigable group header', () => {
    mockUsePathname.mockReturnValue('/documents');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const documentos = screen.getByText('Acervo');
    expect(documentos.closest('a')).toBeNull();

    const header = documentos.closest('button');
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('should activate only the deepest matching child on a nested route', () => {
    mockUsePathname.mockReturnValue('/documents/upload');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getByText('Protocolar').closest('a')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Explorador').closest('a')).not.toHaveAttribute('aria-current', 'page');
  });

  it('should toggle the Acervo group header without navigating', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const header = screen.getByLabelText('Expandir Acervo');
    expect(header).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(header);

    expect(screen.getByLabelText('Recolher Acervo')).toHaveAttribute('aria-expanded', 'true');
  });

  it('should render the user menu in each fixed sidebar', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getAllByTestId('user-menu-mock')).toHaveLength(2);
  });

  describe('modo de uso', () => {
    const departamentos = [{ id: 'dep-1', nome: 'Financeiro' }];

    it('should show the Gestão documental menu when modo de uso is GED', () => {
      mockModoUso = 'GED';
      mockUsePathname.mockReturnValue('/documents/temporalidade');

      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(screen.getByText('Gestão documental')).toBeInTheDocument();
      expect(screen.getByText('Temporalidade').closest('a')).toHaveAttribute('href', '/documents/temporalidade');
      expect(screen.getByText('Transferências').closest('a')).toHaveAttribute('href', '/documents/transferencias');
      expect(screen.getByText('Classificar documentos').closest('a')).toHaveAttribute(
        'href',
        '/documents/classificar-documentos',
      );
    });

    it('should hide the Gestão documental menu when modo de uso is RED', () => {
      mockModoUso = 'RED';
      mockUsePathname.mockReturnValue('/');

      render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

      expect(screen.queryByText('Gestão documental')).not.toBeInTheDocument();
      expect(screen.queryByText('Temporalidade')).not.toBeInTheDocument();
      expect(screen.queryByText('Transferências')).not.toBeInTheDocument();
      expect(screen.queryByText('Classificar documentos')).not.toBeInTheDocument();
      expect(screen.getByText('Acervo')).toBeInTheDocument();
    });

    it('should show "Modo RED" in the department tarja when modo de uso is RED', () => {
      mockModoUso = 'RED';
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
      mockModoUso = 'GED';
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
