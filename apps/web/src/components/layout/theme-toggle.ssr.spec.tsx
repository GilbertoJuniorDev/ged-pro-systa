/** @jest-environment node */
import { renderToString } from 'react-dom/server';
import { useTheme } from 'next-themes';
import { ThemeToggle } from './theme-toggle';

jest.mock('next-themes', () => ({ useTheme: jest.fn() }));

function firstRender(resolvedTheme: 'light' | 'dark' | undefined): string {
  jest.mocked(useTheme).mockReturnValue({ resolvedTheme, setTheme: jest.fn(), themes: [] });
  return renderToString(<ThemeToggle />);
}

describe('ThemeToggle — hidratação', () => {
  // O servidor não conhece o Tema salvo no navegador: um primeiro render diferente quebra a
  // hidratação da página de quem escolheu o escuro.
  it.each(['light', 'dark'] as const)('should match the server markup when the saved theme is %s', (theme) => {
    expect(firstRender(theme)).toBe(firstRender(undefined));
  });
});
