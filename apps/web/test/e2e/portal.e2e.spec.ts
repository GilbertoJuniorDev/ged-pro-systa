import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { COPYRIGHT_NOTICE, DEFAULT_PALETTE } from '@ged/types';
import { deriveSemanticTokens, SEMANTIC_TOKEN_NAMES, THEME_MODES, type Palette, type ThemeMode } from '@ged/utils';

import { ADMIN_EMAIL, ADMIN_PASSWORD, hasAdminCredentials, MISSING_CREDENTIALS_REASON } from './support/login';
import { measureOverflow, waitForSettledLayout } from './support/visual-layout';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Portal como visitante sem sessão (ADR 0002): sempre claro e com a Paleta dele, com o Sistema em
 * qualquer Tema, com zero, um e dois Logos, do celular ao monitor grande.
 *
 * MUTA a Aparência do Portal pela API e a devolve no fim. Os testes de Logo não rodam se já houver
 * um enviado, para nunca perder o do assinante. Faz 1 login, só na API.
 */

test.describe.configure({ mode: 'serial' });

const API_URL = (
  process.env['API_INTERNAL_URL'] ??
  process.env['NEXT_PUBLIC_API_URL'] ??
  'http://localhost:3333'
).replace(/\/$/, '');
const APARENCIA = '/admin/appearance/portal';
const LARGURAS = [375, 768, 1024, 1440] as const;
/** Amarelos: branco sobre eles não passa de 1,6:1, então tudo depende da derivação. */
const EXTREMA: Palette = { primaryColor: '#facc15', secondaryColor: '#fef08a', backgroundColor: '#7f1d1d' };
const NOME_LONGO = `Contrato_de_prestacao_de_servicos_continuados_${'sem_espacos_'.repeat(8)}.pdf`;
const CPF_VALIDO = '52998224725';

interface Aparencia extends Palette {
  readonly useDefaultTheme: boolean;
  readonly hasLogo: boolean;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly footerMessage: string;
}

let request: APIRequestContext;
let token = '';
let original: Aparencia | null = null;

async function api<T>(method: string, rota: string, corpo: { data?: unknown; multipart?: Record<string, { name: string; mimeType: string; buffer: Buffer }> } = {}): Promise<T> {
  const headers = token ? { authorization: `Bearer ${token}` } : undefined;
  const resposta = await request.fetch(API_URL + rota, { method, headers, ...corpo });
  if (!resposta.ok()) throw new Error(`${method} ${rota}: ${resposta.status()} ${await resposta.text()}`);
  const json = (await resposta.json().catch(() => ({}))) as { data: T };
  return json.data;
}

async function salvar(mudancas: Partial<Aparencia>): Promise<void> {
  if (!original) throw new Error('sem a Aparência original');
  const { primaryColor, secondaryColor, backgroundColor, useDefaultTheme, heroTitle, heroSubtitle, footerMessage } = {
    ...original,
    ...mudancas,
  };
  const data = { primaryColor, secondaryColor, backgroundColor, useDefaultTheme, heroTitle, heroSubtitle, footerMessage };
  await api('PUT', APARENCIA, { data });
}

/** Abre o Portal com o Sistema no Tema pedido e a Aparência de agora, sem o cache da web. */
async function abrir(page: Page, tema: ThemeMode): Promise<void> {
  await page.addInitScript((valor) => window.localStorage.setItem('theme', valor), tema);
  // Em desenvolvimento, `no-cache` no pedido da página ignora o Data Cache do Next.
  await page.route(/\/portal$/, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } }),
  );
  await page.goto('/portal');
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${tema}\\b`));
  await waitForSettledLayout(page);
}

interface Item {
  readonly [campo: string]: unknown;
}

/** Listas com o que os dados de exemplo podem não ter: nome longo, cadastro, destaque e páginas. */
async function simularListas(page: Page): Promise<void> {
  const modelo: Item = {
    id: '00000000-0000-4000-8000-000000000001',
    descricao: 'Texto integral do contrato e dos aditivos.',
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 2048,
    classe: { id: 'c1', codigo: '010.1', nome: 'Contratos' },
    destaque: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const itens = [
    { ...modelo, nome: NOME_LONGO, exigeCadastro: true },
    { ...modelo, id: '00000000-0000-4000-8000-000000000002', nome: 'Edital de licitação', exigeCadastro: false },
  ];
  await page.route(/\/public\/documents\/classes$/, (route) =>
    route.fulfill({ json: { success: true, data: [modelo['classe']] } }),
  );
  await page.route(/\/public\/documents(\/destaques|\/recentes)?(\?|$)/, (route) => {
    const url = new URL(route.request().url());
    const lista = url.pathname.endsWith('/documents');
    const pagina = Number(url.searchParams.get('page') ?? '1');
    return route.fulfill({
      json: { success: true, data: lista ? { data: itens, total: 30, page: pagina, limit: 12 } : itens },
    });
  });
}

function tokensEm(alvo: Locator): Promise<Record<string, string>> {
  return alvo.evaluate((el, nomes) => {
    const estilo = getComputedStyle(el);
    return Object.fromEntries(nomes.map((nome) => [nome, estilo.getPropertyValue(`--ged-${nome}`).trim().toLowerCase()]));
  }, [...SEMANTIC_TOKEN_NAMES]);
}

function esperados(paleta: Palette): Record<string, string> {
  const { tokens } = deriveSemanticTokens(paleta, 'light');
  return Object.fromEntries(Object.entries(tokens).map(([nome, valor]) => [nome, valor.toLowerCase()]));
}

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** Contraste e rolagem lateral nas quatro larguras, com os prints. */
async function medir(page: Page, nome: string, trecho = '.ged-portal'): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    await waitForSettledLayout(page);
    const caso = `${nome}--${width}`;
    expect(await measureOverflow(page), caso).toBeNull();
    const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include(trecho).analyze();
    expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
    await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `portal-${caso}.png`), fullPage: true });
  }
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
    await salvar({});
    // Refaz o cache da web com a Aparência devolvida, para a próxima suíte.
    const page = await browser.newPage();
    await abrir(page, 'light');
    await page.close();
  }
  await request?.dispose();
});

for (const [nome, paleta] of [
  ['systa', DEFAULT_PALETTE],
  ['extrema', EXTREMA],
] as const) {
  for (const tema of THEME_MODES) {
    test(`Paleta ${nome}, Sistema no Tema ${tema}: claro, com a Paleta do Portal, legível e sem rolagem lateral`, async ({ page }) => {
      await salvar({ ...paleta, useDefaultTheme: nome === 'systa', footerMessage: `Ouvidoria ${'sem_espacos_'.repeat(12)}` });
      await simularListas(page);
      await abrir(page, tema);

      const tokens = esperados(paleta);
      const classe = page.getByRole('button', { name: /^Todas as (classes|categorias)/ });
      for (const alvo of [page.locator('.ged-portal'), page.getByRole('banner').getByText('Systa GED Pro'), classe]) {
        expect(await tokensEm(alvo)).toEqual(tokens);
      }
      // A mesma cor que a prévia da tela Aparência mostra no botão.
      const baixar = page.getByRole('button', { name: 'Baixar' }).first();
      await expect(baixar).toHaveCSS('background-color', rgb(tokens['primary'] ?? ''));

      await medir(page, `${nome}--${tema}`);

      await page.setViewportSize({ width: 375, height: 812 });
      await classe.click();
      const opcoes = page.getByRole('listbox').locator('..');
      await expect(opcoes).toBeVisible();
      expect(await tokensEm(opcoes)).toEqual(tokens);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('.ged-portal [popover]:popover-open').analyze();
      expect(axe.passes.map((regra) => regra.id)).toContain('color-contrast');
      expect(axe.violations).toEqual([]);
      expect(await measureOverflow(page)).toBeNull();
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `portal-${nome}--${tema}--classes.png`) });
    });
  }
}

test('a mensagem do assinante fica acima do rodapé fixo da Systa', async ({ page }) => {
  await salvar({ footerMessage: 'Ouvidoria: segunda a sexta, das 8h às 17h.' });
  await abrir(page, 'light');

  const mensagem = await page.getByText('Ouvidoria: segunda a sexta').boundingBox();
  const systa = await page.getByRole('contentinfo').getByText(COPYRIGHT_NOTICE).boundingBox();
  expect((mensagem?.y ?? Infinity) + (mensagem?.height ?? 0)).toBeLessThanOrEqual(systa?.y ?? 0);
});

test('Logo: a marca da Systa sem nenhum; o único enviado; e, com dois, o de fundo claro', async ({ page }) => {
  test.skip(original?.hasLogo !== false, 'Já há um Logo enviado nesta instância');
  const enviado = page.getByRole('banner').locator('img[src*="/public/appearance/portal/logo"]:visible');
  await abrir(page, 'dark');
  await expect(enviado).toHaveCount(0);
  await expect(page.locator('img[src="/brand/isotipo.png"]')).toBeVisible();

  const carregado = async (): Promise<string> => {
    await page.reload();
    await expect(enviado).toHaveCount(1);
    await expect.poll(() => enviado.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    return (await enviado.getAttribute('src')) ?? '';
  };

  await enviarLogo(page, 'dark', 'E', '#b45309');
  await carregado();
  await medir(page, 'um-logo');
  await enviarLogo(page, 'light', 'C', '#1e1b4b');
  expect(await carregado()).toContain('background=light');
  await medir(page, 'dois-logos');
});

for (const width of [375, 1440]) {
  test(`cadastro para download a ${width} px: janela no Tema do Portal, com o Sistema escuro`, async ({ page }) => {
    await salvar({ ...EXTREMA, useDefaultTheme: false });
    await simularListas(page);
    await page.route(/\/public\/documents\/[^/]+\/acesso$/, (route) =>
      route.fulfill({ json: { success: true, data: { downloadToken: 'token-de-teste' } } }),
    );
    const baixados: string[] = [];
    await page.route(/\/public\/documents\/[^/]+\/download/, (route) => {
      baixados.push(route.request().url());
      return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4' });
    });
    await page.setViewportSize({ width, height: 812 });
    await abrir(page, 'dark');

    // Livre: baixa direto, sem janela.
    const cartao = (nome: string) => page.getByRole('article').filter({ hasText: nome }).first();
    const livre = page.waitForEvent('download');
    await cartao('Edital de licitação').getByRole('button', { name: 'Baixar' }).click();
    await livre;
    expect(baixados.at(-1)).not.toContain('token=');

    await cartao(NOME_LONGO).getByRole('button', { name: 'Baixar' }).click();
    const janela = page.getByRole('dialog', { name: 'Cadastro para download' });
    await expect(janela).toBeVisible();
    expect(await tokensEm(janela)).toEqual(esperados(EXTREMA));
    const enviar = janela.getByRole('button', { name: 'Cadastrar e baixar' });
    await enviar.click();
    await expect(janela.getByLabel('Nome completo')).toHaveCSS('border-color', rgb(esperados(EXTREMA)['danger'] ?? ''));
    await page.addStyleTag({ content: '*, *::before { transition: none !important; animation-duration: 0s !important; }' });
    expect(await measureOverflow(page)).toBeNull();
    expect(await janela.locator('[data-dialog-body]').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('dialog[open]').analyze();
    expect(axe.violations).toEqual([]);
    mkdirSync(VISUAL_OUT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `portal-cadastro--${width}.png`) });

    await janela.getByLabel('Nome completo').fill('Maria Visitante');
    await janela.getByLabel('E-mail').fill('maria@example.com');
    await janela.getByLabel('CPF ou CNPJ').fill(CPF_VALIDO);
    const comCadastro = page.waitForEvent('download');
    await enviar.click();
    await comCadastro;
    expect(baixados.at(-1)).toContain('token=token-de-teste');
    await expect(janela).toHaveCount(0);
  });
}

test('um aviso fora de janela usa as cores do Portal, com o Sistema escuro, e o de depois as do Sistema', async ({ page }) => {
  await salvar({ ...EXTREMA, useDefaultTheme: false });
  await simularListas(page);
  await page.route(/\/public\/documents\/[^/]+\/download/, (route) => route.fulfill({ status: 500, json: { success: false } }));
  await abrir(page, 'dark');
  await page.getByRole('article').filter({ hasText: 'Edital de licitação' }).first().getByRole('button', { name: 'Baixar' }).click();

  const aviso = page.locator('[data-sonner-toast]').filter({ hasText: 'Erro ao baixar o arquivo.' });
  await expect(aviso).toBeInViewport({ ratio: 1 });
  const cores = esperados(EXTREMA);
  await expect(aviso).toHaveCSS('background-color', rgb(cores['surface-elevated'] ?? ''));
  await expect(aviso).toHaveCSS('color', rgb(cores['danger'] ?? ''));
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(VISUAL_OUT_DIR, 'portal-aviso.png') });

  // A navegação do app leva os avisos de volta às cores do Sistema.
  await page.getByRole('link', { name: 'Área restrita' }).click();
  await expect(page.getByTestId('email')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector('.ged-portal') === null)).toBe(true);
  await page.getByRole('button', { name: 'Esqueceu a senha?' }).click();
  await page.route(/\/auth\/forgot-password$/, (route) => route.fulfill({ json: { success: true, data: {} } }));
  await page.getByLabel('E-mail cadastrado').fill('ninguem@exemplo.invalid');
  await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();
  await expect(page.getByText('Se o e-mail informado estiver cadastrado')).toBeInViewport({ ratio: 1 });
});

test('busca, filtro por Classe e páginas continuam a funcionar sem sessão', async ({ page }) => {
  await simularListas(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await abrir(page, 'light');
  const pedido = (trecho: string) => page.waitForRequest((r) => r.url().includes('/public/documents?') && r.url().includes(trecho));

  const segunda = pedido('page=2');
  await page.getByRole('button', { name: 'Próxima' }).click();
  expect((await segunda).headers()['authorization']).toBeUndefined();
  await expect(page.getByText(/Página 2 de 3/)).toBeVisible();

  const busca = pedido('search=edital');
  await page.getByRole('textbox', { name: 'Buscar por nome do documento' }).fill('edital');
  expect((await busca).url()).toContain('page=1');

  const filtro = pedido('classeId=c1');
  await page.getByRole('button', { name: /^Todas as (classes|categorias)/ }).click();
  await page.getByRole('option', { name: '010.1 — Contratos' }).click();
  expect((await filtro).url()).toContain('search=edital');
});
