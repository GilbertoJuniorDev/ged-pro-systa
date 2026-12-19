import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { signOut } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { UserMenu } from './user-menu';

jest.mock('next-themes', () => ({ useTheme: jest.fn() }));

jest.mock('next-auth/react', () => ({
  signOut: jest.fn(),
  useSession: jest.fn().mockReturnValue({ update: jest.fn() }),
}));

jest.mock('next/navigation', () => ({
  useRouter: jest.fn().mockReturnValue({ push: jest.fn() }),
}));

const mockSignOut = signOut as jest.MockedFunction<typeof signOut>;

const defaultUser = {
  name: 'João Silva',
  email: 'joao@example.com',
  role: 'USER',
};

const setTheme = jest.fn();

function mockTheme(resolvedTheme: 'light' | 'dark') {
  jest.mocked(useTheme).mockReturnValue({ resolvedTheme, setTheme, themes: [] });
}

function openMenu(props: Partial<React.ComponentProps<typeof UserMenu>> = {}) {
  render(<UserMenu user={defaultUser} {...props} />);
  const trigger = screen.getByRole('button');
  fireEvent.click(trigger);
  return trigger;
}

const itemNames = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

describe('UserMenu', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTheme('light');
  });

  it('should offer only Tema and Sair to a user without departments', () => {
    openMenu();
    expect(itemNames()).toEqual(['Ativar tema escuro', 'Sair']);
  });

  it.each([
    ['USER', false],
    ['ADMIN', false],
    ['SUPER_ADMIN', true],
  ])('should show Minha assinatura to %s: %s', (role, visible) => {
    openMenu({ user: { ...defaultUser, role } });

    const link = screen.queryByRole('menuitem', { name: 'Minha assinatura' });
    expect(link?.getAttribute('href') ?? null).toBe(visible ? '/configuracoes/assinatura' : null);
  });

  it('should keep the department switch for who has departments', () => {
    openMenu({ departamentos: [{ id: 'dep-1', nome: 'Financeiro' }] });
    expect(screen.getByRole('menuitem', { name: 'Trocar Departamento' })).toBeInTheDocument();
  });

  it.each([
    ['light', 'Ativar tema escuro', 'dark'],
    ['dark', 'Ativar tema claro', 'light'],
  ] as const)('should switch the theme when it is %s', (current, name, next) => {
    mockTheme(current);
    const trigger = openMenu();

    fireEvent.click(screen.getByRole('menuitem', { name }));

    expect(setTheme).toHaveBeenCalledWith(next);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('should focus the first item, follow the arrow keys and return the focus on Esc', () => {
    const trigger = openMenu();
    const [tema, sair] = screen.getAllByRole('menuitem');
    expect(tema).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(sair).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(tema).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(sair).toHaveFocus();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('should name the avatar and tell the department when compact', () => {
    openMenu({ compact: true, departmentLabel: 'Financeiro', modoUso: 'RED' });

    expect(screen.getByRole('button', { name: 'Menu de João Silva' })).toBeInTheDocument();
    expect(screen.getByText('Financeiro · Modo RED')).toBeInTheDocument();
  });

  it('should display user initials in avatar', () => {
    render(<UserMenu user={defaultUser} />);

    expect(screen.getByText('JS')).toBeInTheDocument();
  });

  it('should display "?" when user name is not provided', () => {
    render(<UserMenu user={{ ...defaultUser, name: null }} />);

    expect(screen.getByText('?')).toBeInTheDocument();
  });

  it('should open the menu popover when the user button is clicked', () => {
    render(<UserMenu user={defaultUser} />);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button');
    fireEvent.click(trigger);

    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('should call signOut with callbackUrl /login when logout button is clicked', () => {
    render(<UserMenu user={defaultUser} />);

    const trigger = screen.getByRole('button');
    fireEvent.click(trigger);

    const logoutButton = screen.getByRole('menuitem', { name: 'Sair' });
    fireEvent.click(logoutButton);

    expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: '/login' });
  });

  it('should close popover when clicking outside the component', () => {
    render(<UserMenu user={defaultUser} />);

    const trigger = screen.getByRole('button');
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
