import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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

jest.mock('./theme-toggle', () => ({
  ThemeToggle: () => <button type="button" aria-label="Alternar tema" />,
}));

jest.mock('@/components/branding/logo', () => ({
  Logo: () => <span data-testid="logo-mock">Systa GED Pro</span>,
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: function MockLink({
    children,
    href,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    className?: string;
  }) {
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  },
}));

const mockUsePathname = usePathname as jest.MockedFunction<typeof usePathname>;

const defaultUser = {
  name: 'Test User',
  email: 'test@example.com',
  role: 'USER',
};

describe('Sidebar', () => {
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

  it('should apply active styles to the current route link', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const dashboardLink = screen.getByText('Dashboard').closest('a');
    expect(dashboardLink).toHaveClass('bg-primary-soft');
  });

  it('should reflect the isOpen prop in the sidebar translate classes', () => {
    mockUsePathname.mockReturnValue('/');

    const { rerender } = render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const aside = screen.getByRole('complementary');
    expect(aside).toHaveClass('-translate-x-full', 'md:translate-x-0');

    rerender(<Sidebar user={defaultUser} isOpen onClose={jest.fn()} />);

    expect(aside).not.toHaveClass('-translate-x-full');
    expect(aside).toHaveClass('translate-x-0', 'md:translate-x-0');
  });

  it('should call onClose when the mobile close button is clicked', () => {
    mockUsePathname.mockReturnValue('/');
    const onClose = jest.fn();

    render(<Sidebar user={defaultUser} isOpen onClose={onClose} />);

    fireEvent.click(screen.getByLabelText('Fechar menu'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should render Explorador as an active child link when on /documents', () => {
    mockUsePathname.mockReturnValue('/documents');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const inventarioLink = screen.getByText('Explorador').closest('a');
    expect(inventarioLink).toHaveAttribute('href', '/documents');
    expect(inventarioLink).toHaveClass('bg-primary-soft');
  });

  it('should render Acervo as a non-navigable group header', () => {
    mockUsePathname.mockReturnValue('/documents');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const documentos = screen.getByText('Acervo');
    expect(documentos.closest('a')).toBeNull();

    const header = documentos.closest('button');
    expect(header).not.toBeNull();
    expect(header).not.toHaveClass('bg-primary-soft');
  });

  it('should activate only the deepest matching child on a nested route', () => {
    mockUsePathname.mockReturnValue('/documents/upload');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getByText('Protocolar').closest('a')).toHaveClass('bg-primary-soft');
    expect(screen.getByText('Explorador').closest('a')).not.toHaveClass('bg-primary-soft');
  });

  it('should toggle the Acervo group header without navigating', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    const header = screen.getByLabelText('Expandir Acervo');
    expect(header).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(header);

    expect(screen.getByLabelText('Recolher Acervo')).toHaveAttribute('aria-expanded', 'true');
  });

  it('should render UserMenu component in the footer', () => {
    mockUsePathname.mockReturnValue('/');

    render(<Sidebar user={defaultUser} isOpen={false} onClose={jest.fn()} />);

    expect(screen.getByLabelText('Alternar tema')).toBeInTheDocument();
    expect(screen.getByTestId('user-menu-mock')).toBeInTheDocument();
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
