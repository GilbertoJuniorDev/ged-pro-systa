import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { COPYRIGHT_NOTICE } from '@ged/types';
import { deriveSemanticTokens, SEMANTIC_TOKEN_NAMES } from '@ged/utils';
import { DEFAULT_PORTAL_APPEARANCE, getPortalAppearance } from '@/lib/appearance';
import { buildSystemThemeCss } from '@/lib/theme-style';
import { ThemeAwareToaster } from '@/providers/theme-aware-toaster';
import { PortalSearchFilter } from './_components/portal-search-filter';
import PortalLayout from './layout';

process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3333';

jest.mock('@/lib/appearance', () => ({
  ...jest.requireActual<object>('@/lib/appearance'),
  getPortalAppearance: jest.fn(),
}));

const DO_SISTEMA = { primaryColor: '#16a34a', secondaryColor: '#0ea5e9', backgroundColor: '#0f172a' };
const DO_PORTAL = {
  ...DEFAULT_PORTAL_APPEARANCE,
  primaryColor: '#b91c1c',
  secondaryColor: '#facc15',
  backgroundColor: '#fff7ed',
  footerMessage: 'Ouvidoria: segunda a sexta, das 8h às 17h.',
};

// jsdom não herda custom properties: sobe a árvore até o ancestral que declara o token.
function tokenAt(el: Element, token: string): string {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const value = getComputedStyle(node).getPropertyValue(`--ged-${token}`).trim();
    if (value) return value;
  }
  return '';
}

beforeAll(() => {
  window.matchMedia ??= jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});

async function renderPortal(aparencia = DO_PORTAL) {
  jest.mocked(getPortalAppearance).mockResolvedValue(aparencia);
  const layout = await PortalLayout({
    children: (
      <PortalSearchFilter
        search=""
        onSearchChange={jest.fn()}
        classeId=""
        onClasseChange={jest.fn()}
        classes={[{ id: 'a', codigo: '01.01', nome: 'Contratos' }]}
        modoUso="GED"
      />
    ),
  });
  return render(<QueryClientProvider client={new QueryClient()}>{layout}</QueryClientProvider>);
}

describe('PortalLayout', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.documentElement.className = '';
  });

  it('tudo no Portal usa a Paleta dele no Tema claro, com o Sistema em outra Paleta e escuro', async () => {
    document.head.innerHTML = `<style>${buildSystemThemeCss(DO_SISTEMA)}</style>`;
    document.documentElement.className = 'dark';
    await renderPortal();

    const esperado = deriveSemanticTokens(DO_PORTAL, 'light').tokens;
    const partes = [
      screen.getByText('Systa GED Pro'),
      screen.getByRole('button', { name: /Todas as classes/ }),
      screen.getByText(DO_PORTAL.footerMessage),
    ];
    for (const parte of partes) {
      for (const token of SEMANTIC_TOKEN_NAMES) expect(tokenAt(parte, token)).toBe(esperado[token]);
    }
  });

  it('os avisos usam a Paleta do Portal enquanto a pessoa está nele, e a do Sistema ao sair', async () => {
    document.head.innerHTML = `<style>${buildSystemThemeCss(DO_SISTEMA)}</style>`;
    document.documentElement.className = 'dark';
    render(<ThemeAwareToaster />); // fica no layout raiz, irmão do Portal
    const { unmount } = await renderPortal();
    act(() => void toast.error('Erro ao baixar o arquivo.'));

    const aviso = await screen.findByText('Erro ao baixar o arquivo.');
    const { tokens: doPortal } = deriveSemanticTokens(DO_PORTAL, 'light');
    for (const token of ['surface-elevated', 'danger'] as const) expect(tokenAt(aviso, token)).toBe(doPortal[token]);

    unmount();
    expect(aviso).toBeInTheDocument();
    expect(tokenAt(aviso, 'danger')).toBe(deriveSemanticTokens(DO_SISTEMA, 'dark').tokens.danger);
    act(() => void toast.dismiss());
  });

  it('a mensagem do assinante vem acima do rodapé fixo da Systa', async () => {
    await renderPortal();

    const mensagem = screen.getByText(DO_PORTAL.footerMessage);
    const systa = screen.getByText(COPYRIGHT_NOTICE);
    expect(screen.getByRole('contentinfo')).toContainElement(systa);
    expect(mensagem.compareDocumentPosition(systa)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
