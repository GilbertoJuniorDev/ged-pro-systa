import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { revalidateAppearanceCache } from '@/lib/actions/revalidate-appearance';
import { apiClient } from '@/lib/api-client';
import type { LogoScope } from '@/lib/appearance';
import { AppearancePageClient } from './appearance-page-client';

process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3333';

const mockRouter = { refresh: jest.fn(), push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { accessToken: 'token-123' } } }),
}));
jest.mock('@/lib/actions/revalidate-appearance', () => ({
  revalidateAppearanceCache: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/api-client', () => ({
  ApiError: class extends Error {},
  apiClient: { get: jest.fn(), put: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(apiClient);

const COLORS = { primaryColor: '#16a34a', secondaryColor: '#a21caf', backgroundColor: '#450a0a' };
const TEXTS = { heroTitle: 'Título', heroSubtitle: 'Subtítulo', footerMessage: 'Rodapé' };

/** A API em memória: o que cada pedido grava é o que a leitura seguinte devolve. */
let saved: Record<string, unknown>;

function change(data: Record<string, unknown>): Promise<unknown> {
  saved = { ...saved, ...data };
  return Promise.resolve(saved);
}

function renderPage(scope: LogoScope = 'system', overrides: Record<string, unknown> = {}) {
  saved = {
    ...COLORS, useDefaultTheme: false, hasLogo: false, hasLightLogo: false, hasDarkLogo: false,
    logoVersion: 3, updatedAt: '2026-01-01', ...(scope === 'portal' && TEXTS), ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AppearancePageClient scope={scope} />
    </QueryClientProvider>,
  );
}

const color = (label: string) => screen.findByRole('textbox', { name: label });
const useSysta = () => screen.getByRole('checkbox', { name: 'Usar as cores padrão da Systa' });
const saveButton = () => screen.getByRole('button', { name: 'Salvar alterações' });
const chooser = (fundo: string) => screen.getByLabelText(new RegExp(`Logo para fundo ${fundo}: (escolher|trocar) arquivo`));
const logoOf = (fundo: string) => within(screen.getByRole('group', { name: `Logo para fundo ${fundo}` }));
const file = (name: string, type = 'image/png') => new File(['bin'], name, { type });
const choose = (fundo: string, chosen: File) => fireEvent.change(chooser(fundo), { target: { files: [chosen] } });

describe('AppearancePageClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    let urls = 0;
    global.URL.createObjectURL = jest.fn(() => `blob:novo-${(urls += 1)}`);
    global.URL.revokeObjectURL = jest.fn();
    api.get.mockImplementation((path) =>
      Promise.resolve(path === '/company' ? { razaoSocial: 'Empresa Exemplo Ltda.', nomeFantasia: null } : saved),
    );
    api.put.mockImplementation((_path, body) => change(body as Record<string, unknown>));
    api.post.mockImplementation((path) =>
      change({ hasLogo: true, [path.endsWith('dark') ? 'hasDarkLogo' : 'hasLightLogo']: true, logoVersion: 4 }),
    );
    api.delete.mockImplementation((path) =>
      change({ [path.endsWith('dark') ? 'hasDarkLogo' : 'hasLightLogo']: false, logoVersion: 4 }),
    );
  });

  describe('cores', () => {
    it('com as cores da Systa, os campos ficam desabilitados e mostram o padrão; ao desmarcar voltam as do assinante', async () => {
      renderPage('system', { useDefaultTheme: true });

      expect(await color('Cor primária')).toHaveValue('#5b1fa6');
      expect(await color('Cor primária')).toBeDisabled();
      expect(await color('Cor secundária')).toHaveValue('#e6339f');
      expect(await color('Cor de fundo')).toHaveValue('#f6f1fd');

      fireEvent.click(useSysta());

      expect(await color('Cor primária')).toHaveValue('#16a34a');
      expect(await color('Cor primária')).toBeEnabled();
      expect(await color('Cor de fundo')).toHaveValue('#450a0a');
    });

    it('usar as cores da Systa guarda as do assinante, mesmo com um campo pela metade', async () => {
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#12' } });
      fireEvent.click(useSysta());
      fireEvent.click(saveButton());

      await waitFor(() =>
        expect(api.put).toHaveBeenCalledWith(
          '/admin/appearance/system',
          { ...COLORS, useDefaultTheme: true },
          { token: 'token-123' },
        ),
      );
    });

    it('avisa com a razão de contraste antes de salvar, sem bloquear', async () => {
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#facc15' } });

      expect(screen.getByText(/cor primária \(#facc15\) tem contraste 1,5:1/)).toBeInTheDocument();
      fireEvent.click(saveButton());

      await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
      expect(await screen.findByText(/tem contraste 1,5:1/)).toBeInTheDocument();
    });

    it('não envia uma cor incompleta', async () => {
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#12' } });
      fireEvent.click(saveButton());

      expect(await screen.findByText('Cor deve estar no formato #RRGGBB')).toBeInTheDocument();
      expect(api.put).not.toHaveBeenCalled();
    });
  });

  describe('Logos', () => {
    it('mostra nos dois fundos o único Logo que o assinante já tem', async () => {
      renderPage('system', { hasLogo: true, hasLightLogo: true });
      await color('Cor primária');

      const url = 'http://localhost:3333/public/appearance/system/logo?v=3&background=light';
      expect(logoOf('claro').getByRole('img')).toHaveAttribute('src', url);
      expect(logoOf('escuro').getByRole('img')).toHaveAttribute('src', url);
      expect(logoOf('escuro').getByText('Este fundo usa o outro Logo.')).toBeInTheDocument();
      expect(logoOf('escuro').queryByRole('button', { name: /remover/ })).not.toBeInTheDocument();
    });

    it('envia cada arquivo para o seu fundo, só ao salvar', async () => {
      renderPage();
      await color('Cor primária');
      const claro = file('claro.png');
      const escuro = file('escuro.webp', 'image/webp');
      choose('claro', claro);
      choose('escuro', escuro);

      expect(logoOf('claro').getByText('claro.png: ainda não salvo.')).toBeInTheDocument();
      expect(api.post).not.toHaveBeenCalled();
      fireEvent.click(saveButton());

      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
      expect(api.post.mock.calls.map(([path, body]) => [path, (body as FormData).get('logo')])).toEqual([
        ['/admin/appearance/system/logo?background=light', claro],
        ['/admin/appearance/system/logo?background=dark', escuro],
      ]);
      // Só o que mudou é enviado.
      expect(api.put).not.toHaveBeenCalled();
      await waitFor(() => expect(saveButton()).toBeDisabled());
    });

    it.each([
      ['SVG', file('logo.svg', 'image/svg+xml')],
      ['JPEG', file('logo.jpg', 'image/jpeg')],
    ])('recusa %s com uma mensagem clara', async (_nome, recusado) => {
      renderPage();
      await color('Cor primária');
      choose('claro', recusado);

      expect(logoOf('claro').getByRole('alert')).toHaveTextContent(
        'Formato não aceito: envie o Logo em PNG ou WebP. SVG e JPEG não são aceitos.',
      );
      expect(saveButton()).toBeDisabled();
    });

    it('recusa um arquivo que o navegador não consegue abrir como imagem', async () => {
      renderPage();
      await color('Cor primária');
      choose('claro', file('disfarçado.png'));
      fireEvent.error(logoOf('claro').getByRole('img'));

      expect(logoOf('claro').getByRole('alert')).toHaveTextContent(/envie o Logo em PNG ou WebP/);
      expect(saveButton()).toBeDisabled();
    });

    it('remove só o Logo pedido, e dá para desfazer antes de salvar', async () => {
      renderPage('system', { hasLogo: true, hasLightLogo: true, hasDarkLogo: true });
      await color('Cor primária');
      const remover = () => fireEvent.click(logoOf('escuro').getByRole('button', { name: /remover/ }));

      remover();
      expect(logoOf('escuro').getByText(/Será removido ao salvar/)).toBeInTheDocument();
      fireEvent.click(logoOf('escuro').getByRole('button', { name: /desfazer/ }));
      expect(saveButton()).toBeDisabled();

      remover();
      fireEvent.click(saveButton());
      await waitFor(() =>
        expect(api.delete).toHaveBeenCalledWith('/admin/appearance/system/logo?background=dark', {
          token: 'token-123',
        }),
      );
      expect(api.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('salvar', () => {
    it('avisa que há alterações não salvas', async () => {
      renderPage();
      const primaria = await color('Cor primária');
      expect(saveButton()).toBeDisabled();
      expect(screen.queryByText('Há alterações não salvas.')).not.toBeInTheDocument();

      fireEvent.change(primaria, { target: { value: '#1d4ed8' } });

      expect(screen.getByText('Há alterações não salvas.')).toBeInTheDocument();
      expect(saveButton()).toBeEnabled();
    });

    it('informa a falha parcial, guarda o que falta e só reenvia isso', async () => {
      api.put.mockRejectedValueOnce(new Error('Servidor indisponível'));
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#1d4ed8' } });
      choose('escuro', file('escuro.png'));
      fireEvent.click(saveButton());

      const alerta = await screen.findByText('Só uma parte foi salva.');
      expect(alerta.parentElement).toHaveTextContent('Salvo: Logo para fundo escuro.');
      expect(alerta.parentElement).toHaveTextContent('Não foi salvo:Cores: Servidor indisponível');
      expect(await color('Cor primária')).toHaveValue('#1d4ed8');
      expect(screen.getByText('Há alterações não salvas.')).toBeInTheDocument();

      fireEvent.click(saveButton());

      await waitFor(() => expect(screen.queryByText('Só uma parte foi salva.')).not.toBeInTheDocument());
      await waitFor(() => expect(saveButton()).toBeDisabled());
      expect(api.put).toHaveBeenCalledTimes(2);
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(await color('Cor primária')).toHaveValue('#1d4ed8');
    });

    it('com o Logo recusado, as cores ficam salvas e o arquivo continua escolhido', async () => {
      api.post.mockRejectedValue(new Error('O arquivo do Logo passa do limite de 2 MB.'));
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#1d4ed8' } });
      choose('claro', file('grande.png'));
      fireEvent.click(saveButton());

      expect(await screen.findByText(/passa do limite de 2 MB/)).toBeInTheDocument();
      expect(logoOf('claro').getByText('grande.png: ainda não salvo.')).toBeInTheDocument();
      expect(saved['primaryColor']).toBe('#1d4ed8');
    });

    // As cores da tela vêm do <style> que o servidor monta a partir de um fetch em cache: sem
    // revalidar antes de re-renderizar, o admin salva e nada muda.
    it('revalida o cache do servidor antes de re-renderizar, e não faz isso se nada foi salvo', async () => {
      const order: string[] = [];
      jest.mocked(revalidateAppearanceCache).mockImplementation(async (scope) => void order.push(scope));
      mockRouter.refresh.mockImplementation(() => order.push('refresh'));
      api.put.mockRejectedValueOnce(new Error('Falhou'));
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#1d4ed8' } });

      fireEvent.click(saveButton());
      expect(await screen.findByText('Nada foi salvo.')).toBeInTheDocument();
      expect(order).toEqual([]);

      fireEvent.click(saveButton());
      await waitFor(() => expect(order).toEqual(['system', 'refresh']));
    });

    it('pergunta antes de trocar de aba com alterações não salvas', async () => {
      renderPage();
      fireEvent.change(await color('Cor primária'), { target: { value: '#1d4ed8' } });
      const portal = screen.getByRole('tab', { name: 'Portal' });

      fireEvent.click(portal);
      fireEvent.click(await screen.findByRole('button', { name: 'Continuar editando' }));
      expect(await color('Cor primária')).toHaveValue('#1d4ed8');
      expect(mockRouter.push).not.toHaveBeenCalled();

      fireEvent.click(portal);
      await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Sair sem salvar' })));
      expect(mockRouter.push).toHaveBeenCalledWith('/admin/aparencia?aba=portal');
    });
  });

  describe('Portal', () => {
    it('salva cores e textos do Portal no endereço dele', async () => {
      renderPage('portal');
      fireEvent.change(await screen.findByLabelText('Título'), { target: { value: 'Transparência' } });
      fireEvent.click(saveButton());

      await waitFor(() =>
        expect(api.put).toHaveBeenCalledWith(
          '/admin/appearance/portal',
          { ...COLORS, ...TEXTS, heroTitle: 'Transparência', useDefaultTheme: false },
          { token: 'token-123' },
        ),
      );
    });

    it('exige os textos, que são públicos', async () => {
      renderPage('portal');
      fireEvent.change(await screen.findByLabelText('Mensagem do rodapé'), { target: { value: '  ' } });
      fireEvent.click(saveButton());

      expect(await screen.findByText('Obrigatório')).toBeInTheDocument();
      expect(api.put).not.toHaveBeenCalled();
    });
  });

  it('mostra a prévia nos dois Temas com o nome do assinante', async () => {
    renderPage();
    await color('Cor primária');

    for (const tema of ['Tema claro', 'Tema escuro']) {
      expect(await within(screen.getByRole('group', { name: tema })).findAllByText('Empresa Exemplo Ltda.')).not.toHaveLength(0);
    }
  });

  // Sem isto, o formulário mostraria os padrões como se fossem a configuração salva.
  it('mostra erro em vez do formulário quando a carga falha', async () => {
    api.get.mockRejectedValue(new Error('fora do ar'));
    renderPage();

    expect(await screen.findByText(/não foi possível carregar a aparência salva/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).not.toBeInTheDocument();
  });
});
