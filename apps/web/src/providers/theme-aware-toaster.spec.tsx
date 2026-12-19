import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { deriveSemanticTokens, meetsContrast, type SemanticTokenName } from '@ged/utils';
import { DEFAULT_SYSTEM_PALETTE } from '@/lib/theme-style';
import { ThemeAwareToaster } from './theme-aware-toaster';

jest.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }));

beforeAll(() => {
  window.matchMedia ??= jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});

async function tokenDoAviso(propriedade: string): Promise<SemanticTokenName> {
  const lista = (await screen.findByText('Aviso')).closest<HTMLElement>('[data-sonner-toaster]');
  const valor = lista?.style.getPropertyValue(propriedade) ?? '';
  expect(valor).toMatch(/^var\(--ged-[a-z-]+\)$/);
  return valor.slice('var(--ged-'.length, -1) as SemanticTokenName;
}

it.each(['normal', 'success', 'info', 'warning', 'error'])(
  'should paint the %s toast with semantic tokens that reach 4.5:1 in both themes',
  async (tipo) => {
    render(<ThemeAwareToaster />);
    act(() => void toast('Aviso'));
    const fundo = await tokenDoAviso(`--${tipo}-bg`);
    const texto = await tokenDoAviso(`--${tipo}-text`);
    await tokenDoAviso(`--${tipo}-border`);
    for (const tema of ['light', 'dark'] as const) {
      const { tokens } = deriveSemanticTokens(DEFAULT_SYSTEM_PALETTE, tema);
      expect(meetsContrast(tokens[texto], [tokens[fundo]])).toBe(true);
    }
    act(() => void toast.dismiss());
  },
);
