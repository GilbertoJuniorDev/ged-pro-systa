import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { COPYRIGHT_NOTICE, DEFAULT_PALETTE } from '@ged/types';
import { deriveSemanticTokens, THEME_MODES, type Palette, type SemanticTokenName, type ThemeMode } from '@ged/utils';

import { ADMIN_EMAIL, ADMIN_PASSWORD, hasAdminCredentials, MISSING_CREDENTIALS_REASON } from './support/login';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Telas de entrada como visitante: Paletas extremas, zero, um e dois Logos, celular com o teclado
 * aberto, só teclado, e o selo do Modo de uso quando a API falha ou demora.
 *
 * MUTA a Aparência do Sistema pela API e a devolve no fim. O teste de Logo não roda se já houver um
 * enviado, para nunca perder o do assinante. Faz 1 login, só na API.
 */

test.describe.configure({ mode: 'serial' });

const API_URL = (
  process.env['API_INTERNAL_URL'] ??
  process.env['NEXT_PUBLIC_API_URL'] ??
  'http://localhost:3333'
).replace(/\/$/, '');
const APARENCIA = '/admin/appearance/system';
const LARGURAS = [375, 768, 1024, 1440] as const;
const SELO = /^(Repositório de Documentos|Gestão Documental)$/;
const PALETAS: Readonly<Record<string, Palette>> = {
  systa: DEFAULT_PALETTE,
  /** Claras demais para texto branco, sobre um fundo escuro. */
  amarela: { primaryColor: '#facc15', secondaryColor: '#fef08a', backgroundColor: '#7f1d1d' },
  branca: { primaryColor: '#ffffff', secondaryColor: '#ffffff', backgroundColor: '#ffffff' },
  preta: { primaryColor: '#000000', secondaryColor: '#000000', backgroundColor: '#000000' },
};
/** Tokens de texto com 4,5:1 provado sobre o vidro com qualquer coisa atrás (`theme-brand.spec.ts`). */
const NO_VIDRO: readonly SemanticTokenName[] = ['foreground', 'muted-foreground', 'primary', 'danger', 'primary-foreground'];
/** O único provado sobre o degradê da marca. */
const NO_PAINEL: readonly SemanticTokenName[] = ['brand-foreground'];

interface Aparencia extends Palette {
  readonly useDefaultTheme: boolean;
  readonly hasLogo: boolean;
}

let request: APIRequestContext;
let token = '';
let original: Aparencia | null = null;

async function api<T>(method: string, rota: string, corpo: { data?: unknown; multipart?: Record<string, { name: string; mimeType: string; buffer: Buffer }> } = {}): Promise<T> {
  const headers = token ? { authorization: `Bearer ${token}` } : undefined;
  const resposta = await request.fetch(API_URL + rota, { method, headers, ...corpo });
  if (!resposta.ok()) throw new Error(`${method} ${rota}: ${resposta.status()} ${await resposta.text()}`);
  return ((await resposta.json().catch(() => ({}))) as { data: T }).data;
}

async function salvar({ primaryColor, secondaryColor, backgroundColor }: Palette, useDefaultTheme = false): Promise<void> {
  await api('PUT', APARENCIA, { data: { primaryColor, secondaryColor, backgroundColor, useDefaultTheme } });
}

/** Abre a tela com a Aparência de agora, sem o cache da web. */
async function abrir(page: Page, rota: string, tema: ThemeMode = 'light'): Promise<void> {
  await page.addInitScript((valor) => window.localStorage.setItem('theme', valor), tema);
  // Em desenvolvimento, `no-cache` no pedido da página ignora o Data Cache do Next.
  await page.route(
    (url) => url.pathname === rota.split('?')[0],
    (route) => route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } }),
  );
  await page.goto(rota);
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${tema}\\b`));
  await waitForSettledLayout(page);
}

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** Textos visíveis de um trecho cuja cor não é um dos tokens provados para o fundo dele. */
function coresForaDosTokens(page: Page, trecho: string, permitidas: readonly string[]): Promise<string[]> {
  return page.locator(trecho).evaluate((raiz, cores) => {
    const fora: string[] = [];
    for (const el of raiz.querySelectorAll<HTMLElement>('*')) {
      const temTexto = [...el.childNodes].some((no) => no.nodeType === Node.TEXT_NODE && no.textContent?.trim());
      if (!temTexto || !el.checkVisibility()) continue;
      const { color, opacity } = getComputedStyle(el);
      if (!cores.includes(color) || opacity !== '1') fora.push(`${el.textContent?.trim()}: ${color}, opacidade ${opacity}`);
    }
    return fora;
  }, permitidas);
}

/** Contraste, cores dos textos e rolagem lateral nas quatro larguras, com os prints. */
async function medir(page: Page, nome: string, paleta: Palette, tema: ThemeMode): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const { tokens } = deriveSemanticTokens(paleta, tema);
  const cdp = await page.context().newCDPSession(page);
  const transparencia = (value: 'reduce' | 'no-preference') =>
    cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value }] });

  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    const caso = `${nome}--${tema}--${width}`;
    await transparencia('no-preference');
    await waitForSettledLayout(page);
    expect(await measureOverflow(page), caso).toBeNull();
    expect(await coresForaDosTokens(page, '.glass', NO_VIDRO.map((t) => rgb(tokens[t]))), caso).toEqual([]);
    const painel = page.locator('aside:visible');
    if ((await painel.count()) > 0) {
      expect(await coresForaDosTokens(page, 'aside', NO_PAINEL.map((t) => rgb(tokens[t]))), caso).toEqual([]);
    }
    await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `entrada-${caso}.png`), fullPage: true });

    await transparencia('reduce'); // com o cartão sólido, o axe consegue medir
    const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('.glass').analyze();
    expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
  }
  await cdp.detach();
}

/** Um Logo de verdade, com fundo transparente, desenhado no próprio navegador. */
async function enviarLogo(page: Page, fundo: 'light' | 'dark', texto: string, cor: string): Promise<void> {
  const base64 = await page.evaluate(
    ([text, fill]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 120, height: 120 });
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('sem canvas');
      ctx.fillStyle = fill;
      ctx.font = 'bold 110px sans-serif';
      ctx.fillText(text, 16, 100);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    },
    [texto, cor] as const,
  );
  const logo = { name: `${fundo}.png`, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
  await api('POST', `${APARENCIA}/logo?background=${fundo}`, { multipart: { logo } });
}

test.beforeAll(async ({ playwright }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  request = await playwright.request.newContext();
  const login = await api<{ accessToken: string }>('POST', '/auth/login', {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  token = login.accessToken;
  original = await api<Aparencia>('GET', APARENCIA);
});

test.beforeEach(({ page }) => {
  test.setTimeout(180_000); // a primeira visita compila a rota no servidor de desenvolvimento
  page.setDefaultTimeout(20_000);
});

test.afterAll(async ({ browser }) => {
  test.setTimeout(120_000);
  if (original) {
    if (!original.hasLogo) await api('DELETE', `${APARENCIA}/logo`);
    await salvar(original, original.useDefaultTheme);
    // Refaz o cache da web com a Aparência devolvida, para a próxima suíte.
    const page = await browser.newPage();
    await abrir(page, '/login');
    await page.close();
  }
  await request?.dispose();
});

for (const [nome, paleta] of Object.entries(PALETAS)) {
  for (const tema of THEME_MODES) {
    test(`Paleta ${nome}, Tema ${tema}: login legível, com erro e recuperação, e sem rolagem lateral`, async ({ page }) => {
      await salvar(paleta, nome === 'systa');
      await abrir(page, '/login', tema);
      await expect(page.getByText(SELO).filter({ visible: true })).toHaveCount(1);
      await page.getByTestId('submit').click();
      await expect(page.getByTestId('password')).toHaveAccessibleDescription(/8 caracteres/);
      await medir(page, `login-${nome}`, paleta, tema);

      await page.getByRole('button', { name: 'Esqueceu a senha?' }).click();
      await expect(page.getByLabel('E-mail cadastrado')).toBeFocused();
      await medir(page, `recuperacao-${nome}`, paleta, tema);
    });
  }
}

test('Logo: o único enviado vale nos dois Temas; com dois, cada Tema usa o seu', async ({ page }) => {
  test.skip(original?.hasLogo !== false, 'Já há um Logo enviado nesta instância');
  await salvar(DEFAULT_PALETTE, true);
  await abrir(page, '/login');
  const enviado = page.locator('img[src*="/public/appearance/system/logo"]:visible');
  await expect(enviado).toHaveCount(0);

  const conferir = async (nome: string, endereco: (tema: ThemeMode) => string): Promise<void> => {
    for (const tema of THEME_MODES) {
      await page.unrouteAll();
      await abrir(page, '/login', tema);
      await expect(enviado).toHaveCount(1);
      await expect.poll(() => enviado.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      expect(await enviado.getAttribute('src')).toContain(endereco(tema));
      await medir(page, nome, DEFAULT_PALETTE, tema);
    }
  };
  await enviarLogo(page, 'dark', 'E', '#f59e0b');
  await conferir('um-logo', () => '/logo?v=');
  await enviarLogo(page, 'light', 'C', '#1e1b4b');
  await conferir('dois-logos', (tema) => `background=${tema}`);
});

for (const [caso, responder] of [
  ['falha', (page: Page) => page.route('**/public/modo-uso', (route) => route.fulfill({ status: 500, json: { success: false } }))],
  ['não responde', (page: Page) => page.route('**/public/modo-uso', () => undefined)],
] as const) {
  test(`quando a consulta do modo ${caso}, o login funciona sem o selo`, async ({ page }) => {
    await responder(page);
    const pedido = page.waitForRequest('**/public/modo-uso');
    await abrir(page, '/login');
    await pedido;

    await expect(page.getByText(SELO)).toHaveCount(0);
    await page.getByTestId('email').fill('nao-e-um-email');
    await page.getByTestId('submit').click();
    await expect(page.getByTestId('email')).toHaveAccessibleDescription('E-mail inválido');
  });
}

test('celular com o teclado aberto: tudo continua alcançável, sem nada por cima', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 360 });
  await abrir(page, '/login');

  await expect(page.locator('.glass img').filter({ visible: true })).toBeInViewport({ ratio: 1 });
  for (const alvo of [page.getByTestId('email'), page.getByTestId('password'), page.getByTestId('submit')]) {
    // O ponteiro real falha se algo estiver por cima. Sem clicar: enviar vazio levaria o foco ao e-mail.
    await alvo.hover();
    await expect(alvo).toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: path.join(VISUAL_OUT_DIR, 'entrada-teclado.png') });
  await page.getByText(COPYRIGHT_NOTICE).scrollIntoViewIfNeeded();
  await expect(page.getByText(COPYRIGHT_NOTICE)).toBeInViewport({ ratio: 1 });
  expect(await measureOverflow(page)).toBeNull();
});

test('só com o teclado: a ordem segue a tela, e a recuperação devolve o foco', async ({ page }) => {
  await abrir(page, '/login');
  await page.getByTestId('email').focus();
  const seguintes = [
    page.getByRole('button', { name: 'Esqueceu a senha?' }),
    page.getByTestId('password'),
    page.getByRole('button', { name: 'Mostrar senha' }),
    page.getByRole('checkbox', { name: 'Lembrar de mim neste dispositivo' }),
    page.getByTestId('submit'),
  ];
  for (const alvo of seguintes) {
    await page.keyboard.press('Tab');
    await expect(alvo).toBeFocused();
  }

  await seguintes[0]?.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('E-mail cadastrado')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Esqueceu a senha?' })).toBeFocused();
});

test('a recuperação responde o mesmo para um e-mail sem conta, e volta ao login', async ({ page }) => {
  await abrir(page, '/login');
  await page.getByRole('button', { name: 'Esqueceu a senha?' }).click();
  await page.getByLabel('E-mail cadastrado').fill('ninguem@exemplo.invalid');
  await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();

  await expect(page.getByText('Se o e-mail informado estiver cadastrado, você receberá as instruções em breve.')).toBeVisible();
  await expect(page.getByTestId('email')).toBeVisible();
});
