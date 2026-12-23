import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  deriveSemanticTokens,
  SEMANTIC_TOKEN_NAMES,
  THEME_MODES,
  type Palette,
  type ThemeMode,
} from '@ged/utils';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Aparência com clique real: cores, Logos, um só botão de salvar e aviso ao sair. A área
 * autenticada é colorida pelos tokens `--ged-*` (ADR 0002), conferidos aqui com a derivação de
 * `@ged/utils` como fonte da verdade.
 *
 * MUTA a Aparência da instância e a devolve no fim. Os testes de Logo não rodam se já houver um
 * Logo enviado, para nunca perder o do assinante. Faz 1 login.
 */

test.describe.configure({ mode: 'serial' });

const SYSTEM_PAGE = '/admin/aparencia';
const PORTAL_PAGE = '/admin/aparencia?aba=portal';
const LARGURAS = [375, 768, 1024, 1440] as const;
/** Cor inconfundível, para nenhuma asserção passar por acidente; branco sobre ela dá 3,3:1. */
const TEST_PRIMARY = '#16a34a';

type Scope = 'system' | 'portal';
interface Aparencia extends Palette {
  readonly useDefaultTheme: boolean;
  readonly hasLogo: boolean;
  readonly heroTitle?: string;
  readonly heroSubtitle?: string;
  readonly footerMessage?: string;
}

let context: BrowserContext;
let page: Page;
let apiUrl = '';
let originais: Readonly<Record<Scope, Aparencia>> | null = null;

async function api<T>(method: string, rota: string, data?: unknown): Promise<T> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  const resposta = await context.request.fetch(apiUrl + rota, {
    method,
    headers: { authorization: `Bearer ${sessao.user.accessToken}` },
    data,
  });
  if (!resposta.ok()) throw new Error(`${method} ${rota}: ${resposta.status()} ${await resposta.text()}`);
  return ((await resposta.json()) as { data: T }).data;
}

/** Só os campos que o PUT aceita. */
function gravaveis(scope: Scope, aparencia: Aparencia): object {
  const { primaryColor, secondaryColor, backgroundColor, useDefaultTheme } = aparencia;
  const cores = { primaryColor, secondaryColor, backgroundColor, useDefaultTheme };
  const { heroTitle, heroSubtitle, footerMessage } = aparencia;
  return scope === 'system' ? cores : { ...cores, heroTitle, heroSubtitle, footerMessage };
}

const salvar = () => page.getByRole('button', { name: 'Salvar alterações' });
const cor = (nome: string) => page.getByRole('textbox', { name: nome, exact: true });
const usarSysta = () => page.getByRole('checkbox', { name: 'Usar as cores padrão da Systa' });
const grupo = (fundo: string) => page.getByRole('group', { name: `Logo para fundo ${fundo}` });
const tema = (nome: string) => page.getByRole('group', { name: nome });

async function abrir(endereco: string): Promise<void> {
  await page.goto(endereco);
  await expect(usarSysta()).toBeVisible({ timeout: 60_000 });
}

async function escolher(fundo: string, arquivo: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const seletor = page.waitForEvent('filechooser');
  await grupo(fundo).getByLabel(/arquivo$/).click();
  await (await seletor).setFiles(arquivo);
}

/** Um Logo de verdade, com fundo transparente, desenhado no próprio navegador. */
async function desenhar(
  texto: string,
  color: string,
  mimeType: 'image/png' | 'image/webp' | 'image/jpeg',
  largura = 240,
): Promise<Buffer> {
  const url = await page.evaluate(
    ([text, fill, type, width]) => {
      const canvas = document.createElement('canvas');
      canvas.width = Number(width);
      canvas.height = 80;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('sem canvas');
      ctx.fillStyle = fill ?? '';
      ctx.font = 'bold 56px sans-serif';
      ctx.fillText(text ?? '', 8, 60);
      return canvas.toDataURL(type);
    },
    [texto, color, mimeType, String(largura)],
  );
  expect(url).toContain(`data:${mimeType};base64,`);
  return Buffer.from(url.split(',')[1] ?? '', 'base64');
}

async function usarTema(alvo: Page, theme: ThemeMode): Promise<void> {
  await alvo.evaluate((t) => window.localStorage.setItem('theme', t), theme);
  await alvo.reload();
  await expect(alvo.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
}

/** Tokens `--ged-*` efetivos no `<html>`. */
function tokensOnRoot(): Promise<Record<string, string>> {
  return page.evaluate((names) => {
    const root = getComputedStyle(document.documentElement);
    return Object.fromEntries(
      names.map((name) => [name, root.getPropertyValue(`--ged-${name}`).trim().toLowerCase()]),
    );
  }, [...SEMANTIC_TOKEN_NAMES]);
}

/** Contraste e largura da tela como está, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const antes = page.viewportSize();
  for (const width of LARGURAS) {
    // Alta o bastante para a tela inteira sair no print: a rolagem é do <main>, não da página.
    await page.setViewportSize({ width, height: 2600 });
    for (const theme of THEME_MODES) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, theme);
      const caso = `${nome}--${width}--${theme}`;
      const sobra = await page.evaluate(() =>
        Math.max(
          ...[document.documentElement, document.querySelector('main')].map((el) => (el ? el.scrollWidth - el.clientWidth : 0)),
        ),
      );
      expect(sobra, caso).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('main').analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `aparencia-${caso}.png`) });
    }
  }
  if (antes) await page.setViewportSize(antes);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  context.setDefaultTimeout(15_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  apiUrl = (await connectApi(context.request)).url;
  originais = {
    system: await api<Aparencia>('GET', '/admin/appearance/system'),
    portal: await api<Aparencia>('GET', '/admin/appearance/portal'),
  };
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  page?.on('dialog', (aviso) => void aviso.accept()); // um teste que falhou pode ter deixado a tela suja
  for (const scope of ['system', 'portal'] as const) {
    const original = originais?.[scope];
    if (!original) continue;
    if (!original.hasLogo) await api('DELETE', `/admin/appearance/${scope}/logo`);
    try {
      // O último envio é pela tela: só ele limpa o cache da web, que senão mostraria a Paleta de
      // teste à próxima suíte. A primária de teste garante que haja o que salvar.
      const quase = { ...original, primaryColor: TEST_PRIMARY, useDefaultTheme: false };
      await api('PUT', `/admin/appearance/${scope}`, gravaveis(scope, quase));
      await abrir(scope === 'system' ? SYSTEM_PAGE : PORTAL_PAGE);
      await cor('Cor primária').fill(original.primaryColor);
      if (original.useDefaultTheme) await usarSysta().click();
      await salvar().click();
      await expect(salvar()).toBeDisabled();
      await expect(page.getByText('Há alterações não salvas.')).toHaveCount(0);
    } finally {
      await api('PUT', `/admin/appearance/${scope}`, gravaveis(scope, original));
    }
  }
  await context?.close();
});

test('os endereços antigos abrem a aba certa', async () => {
  test.setTimeout(120_000);
  await abrir('/admin/aparencia-portal');
  await expect(page).toHaveURL(/\/admin\/aparencia\?aba=portal$/);
  await expect(page.getByRole('tab', { name: 'Portal' })).toHaveAttribute('aria-selected', 'true');

  await abrir('/admin/aparencia-sistema');
  await expect(page).toHaveURL(/\/admin\/aparencia$/);
  await page.getByRole('tab', { name: 'Portal' }).click();
  await expect(page.getByLabel('Mensagem do rodapé')).toBeVisible();
});

test('a cor salva vale nos tokens dos dois Temas sem recarregar, com o aviso de contraste', async () => {
  test.setTimeout(120_000);
  await abrir(SYSTEM_PAGE);
  if (await usarSysta().isChecked()) await usarSysta().click();
  await cor('Cor primária').fill(TEST_PRIMARY);
  await expect(page.getByText(/cor primária \(#16a34a\) tem contraste 3,3:1/)).toBeVisible();
  const changed: Palette = {
    primaryColor: TEST_PRIMARY,
    secondaryColor: await cor('Cor secundária').inputValue(),
    backgroundColor: await cor('Cor de fundo').inputValue(),
  };
  await salvar().click();
  await expect(page.getByText('Aparência do Sistema salva.')).toBeVisible();
  await expect(salvar()).toBeDisabled();

  // Sem recarregar: o <style> do RootLayout precisa ter sido revalidado.
  const current: ThemeMode = (await page.locator('html').getAttribute('class'))?.includes('dark') ? 'dark' : 'light';
  await expect
    .poll(async () => (await tokensOnRoot())['primary'], { timeout: 15_000 })
    .toBe(deriveSemanticTokens(changed, current).tokens.primary.toLowerCase());

  for (const theme of THEME_MODES) {
    await usarTema(page, theme);
    const esperados = Object.entries(deriveSemanticTokens(changed, theme).tokens);
    expect(await tokensOnRoot(), `tokens no Tema ${theme}`).toEqual(
      Object.fromEntries(esperados.map(([nome, valor]) => [nome, valor.toLowerCase()])),
    );
  }
});

test('as cores da Systa desabilitam os campos, e as do assinante voltam ao desmarcar', async () => {
  await abrir(SYSTEM_PAGE);
  await usarSysta().click();
  await expect(cor('Cor primária')).toBeDisabled();
  await expect(cor('Cor primária')).toHaveValue('#5b1fa6');
  await salvar().click();
  await expect(salvar()).toBeDisabled();

  await abrir(SYSTEM_PAGE);
  await expect(usarSysta()).toBeChecked();
  await usarSysta().click();
  await expect(cor('Cor primária')).toHaveValue(TEST_PRIMARY);
});

test('sair com alterações não salvas pergunta antes: menu, aba e voltar', async () => {
  test.setTimeout(120_000);
  await page.goto('/configuracoes');
  await page.getByRole('link', { name: /^Aparência/ }).last().click();
  await expect(usarSysta()).toBeVisible({ timeout: 60_000 });
  await usarSysta().click();
  await expect(page.getByText('Há alterações não salvas.')).toBeVisible();

  const pergunta = page.getByRole('dialog', { name: 'Sair sem salvar?' });
  const continuar = pergunta.getByRole('button', { name: 'Continuar editando' });
  await page.getByRole('navigation', { name: 'Principal' }).last().getByRole('link', { name: 'Usuários' }).click();
  await expect(pergunta).toBeVisible();
  await continuar.click();
  await page.getByRole('tab', { name: 'Portal' }).click();
  await expect(pergunta).toBeVisible();
  await continuar.click();
  await page.evaluate(() => window.history.back());
  await expect(pergunta).toBeVisible();
  await continuar.click();
  await expect(page).toHaveURL(/\/admin\/aparencia$/);
  await expect(page.getByText('Há alterações não salvas.')).toBeVisible();

  await page.evaluate(() => window.history.back());
  await pergunta.getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/\/configuracoes$/);

  // Avançar leva à página seguinte do histórico, não à anterior.
  await page.goForward();
  await expect(usarSysta()).toBeVisible();
  await page.getByRole('navigation', { name: 'Principal' }).last().getByRole('link', { name: 'Usuários' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/, { timeout: 60_000 }); // a primeira visita compila
  await page.goBack();
  await usarSysta().click();
  await expect(page.getByText('Há alterações não salvas.')).toBeVisible();
  await page.evaluate(() => window.history.forward());
  await pergunta.getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
});

test('cada Logo aparece no seu fundo; com um só, ele vale para os dois', async ({ browser }) => {
  test.skip(originais?.system.hasLogo !== false, 'Já há um Logo enviado nesta instância');
  test.setTimeout(240_000);
  await abrir(SYSTEM_PAGE);
  const claro = { name: 'claro.png', mimeType: 'image/png', buffer: await desenhar('CLARO', '#1e1b4b', 'image/png') };
  const escuro = { name: 'escuro.webp', mimeType: 'image/webp', buffer: await desenhar('ESCURO', '#ffffff', 'image/webp') };

  /** O endereço da imagem visível e carregada. */
  const visivel = async (alvo: Page, seletor: string): Promise<string> => {
    const imagem = alvo.locator(`${seletor} img[src*="/public/appearance/system/logo"]:visible`);
    await expect(imagem).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => imagem.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    return (await imagem.getAttribute('src')) ?? '';
  };
  const anonimo = await browser.newPage();

  try {
    await escolher('escuro', escuro);
    await expect(tema('Tema claro').locator('img[src^="blob:"]')).toHaveCount(2);
    await salvar().click();
    await expect(salvar()).toBeDisabled();
    await expect(grupo('claro')).toContainText('Este fundo usa o outro Logo.');
    await visivel(page, 'aside');
    await anonimo.goto('/login');
    for (const theme of THEME_MODES) {
      await usarTema(anonimo, theme);
      await visivel(anonimo, 'body');
    }

    await escolher('claro', claro);
    await salvar().click();
    await expect(salvar()).toBeDisabled();
    // A barra lateral é escura nos dois Temas; o login segue o Tema.
    for (const theme of THEME_MODES) {
      await usarTema(page, theme);
      expect(await visivel(page, 'aside')).toContain('background=dark');
      await usarTema(anonimo, theme);
      expect(await visivel(anonimo, 'body')).toContain(`background=${theme}`);
      await anonimo.screenshot({ path: path.join(VISUAL_OUT_DIR, `aparencia-login--${theme}.png`) });
    }
  } finally {
    await anonimo.close();
  }
});

test('um Logo largo ou estreito fica do tamanho da barra, inteiro, e sem empurrar o que está ao lado', async ({ browser }) => {
  test.skip(originais?.system.hasLogo !== false || originais.portal.hasLogo, 'Já há um Logo enviado nesta instância');
  test.setTimeout(300_000);
  // Sem o Logo de fundo escuro que o teste anterior deixa: na barra, ele venceria o enviado aqui.
  for (const scope of ['system', 'portal']) await api('DELETE', `/admin/appearance/${scope}/logo`);
  const visitante = await browser.newPage();

  /** O Logo como desenhado, dentro da caixa que o contém, e o nome ao lado ou abaixo, inteiro. */
  const conferir = async (alvo: Page, caso: string, caixa: string, minimo: number, natural: number): Promise<void> => {
    const imagem = alvo.locator(`${caixa} img[src*="/logo?"]:visible`).first();
    await expect(imagem, caso).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => imagem.evaluate((img: HTMLImageElement) => img.naturalWidth), `${caso}: o Logo recém-enviado`).toBe(natural);
    const medida = await imagem.evaluate(async (img: HTMLImageElement, seletor) => {
      const entradas = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
      await Promise.allSettled(entradas.map((a) => a.finished));
      const { width, height, left, right, top, bottom } = img.getBoundingClientRect();
      const dentro = img.closest(seletor)?.getBoundingClientRect();
      const nome = img.closest('[data-logo]')?.getBoundingClientRect();
      const escala = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      return {
        largura: img.naturalWidth * escala,
        cabe: !!dentro && [{ left, right, top, bottom }, nome].every(
          (r) => !!r && r.left >= dentro.left && r.right <= dentro.right && r.top >= dentro.top && r.bottom <= dentro.bottom,
        ),
      };
    }, caixa);
    expect(medida.largura, caso).toBeGreaterThanOrEqual(minimo);
    expect(medida.cabe, `${caso}: cabe na barra`).toBe(true);
    const sobra = await alvo.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra, caso).toBeLessThanOrEqual(0);
    await alvo.screenshot({ path: path.join(VISUAL_OUT_DIR, `aparencia-logo-${caso}.png`) });
  };

  try {
    mkdirSync(VISUAL_OUT_DIR, { recursive: true });
    for (const [forma, texto, largura, minimo, minimoNaTira] of [
      ['largo', 'PREFEITURA', 400, 120, 50],
      ['estreito', 'P', 48, 18, 18],
    ] as const) {
      const buffer = await desenhar(texto, '#db2777', 'image/png', largura);
      for (const endereco of [SYSTEM_PAGE, PORTAL_PAGE]) {
        await abrir(endereco);
        await escolher('claro', { name: `${forma}.png`, mimeType: 'image/png', buffer });
        await salvar().click();
        await expect(salvar()).toBeDisabled();
      }
      await conferir(page, `${forma}-barra-1280`, 'aside', minimo, largura);
      await page.setViewportSize({ width: 1024, height: 800 });
      await conferir(page, `${forma}-tira-1024`, 'aside', minimoNaTira, largura);
      await page.setViewportSize({ width: 375, height: 800 });
      await page.getByRole('button', { name: 'Abrir menu' }).click();
      await conferir(page, `${forma}-gaveta-375`, 'dialog > div', minimo, largura);
      await page.setViewportSize({ width: 1280, height: 800 });

      for (const width of [375, 1280]) {
        await visitante.setViewportSize({ width, height: 800 });
        await visitante.goto('/login');
        await conferir(visitante, `${forma}-login-${width}`, '.glass', minimo, largura);
        await visitante.goto('/portal');
        await conferir(visitante, `${forma}-portal-${width}`, 'header', minimo, largura);
      }
    }
  } finally {
    await visitante.close();
  }
});

test('recusa SVG na hora; o que só a API recusa não impede o resto, e a tela diz o que faltou', async () => {
  test.skip(originais?.system.hasLogo !== false, 'Já há um Logo enviado nesta instância');
  test.setTimeout(300_000);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  await abrir(SYSTEM_PAGE);
  await escolher('claro', { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: svg });
  await expect(grupo('claro').getByRole('alert')).toContainText('SVG e JPEG não são aceitos');
  await escolher('claro', { name: 'disfarçado.png', mimeType: 'image/png', buffer: svg });
  await expect(grupo('claro').getByRole('alert')).toContainText('SVG e JPEG não são aceitos');
  await expect(salvar()).toBeDisabled();

  // Um JPEG com nome de PNG abre no navegador: quem o recusa é a API, pelo conteúdo.
  const jpeg = await desenhar('JPEG', '#ffffff', 'image/jpeg');
  if (await usarSysta().isChecked()) await usarSysta().click();
  await cor('Cor primária').fill('#facc15');
  await cor('Cor secundária').fill('#F5C2E0');
  await escolher('claro', { name: 'foto.png', mimeType: 'image/png', buffer: jpeg });
  await salvar().click();
  const alerta = page.getByRole('alert').filter({ hasText: 'Só uma parte foi salva.' });
  await expect(alerta).toContainText('Salvo: Cores.');
  await expect(alerta).toContainText('Logo para fundo claro: Formato não aceito');
  await expect(grupo('claro')).toContainText('foto.png: ainda não salvo.');
  expect(await api<Aparencia>('GET', '/admin/appearance/system')).toMatchObject({ primaryColor: '#facc15' });
  await medir('sistema-falha-parcial');

  await grupo('claro').getByRole('button', { name: /desfazer/ }).click();
  await expect(page.getByText('Há alterações não salvas.')).toHaveCount(0);
});

test('o Portal tem Paleta própria mesmo compartilhando o documento', async () => {
  test.setTimeout(240_000);
  await abrir(PORTAL_PAGE);
  if (await usarSysta().isChecked()) await usarSysta().click();
  await cor('Cor primária').fill('#b91c1c');
  await page.getByLabel('Título', { exact: true }).fill('Transparência municipal');
  await medir('portal-editando');
  await salvar().click();
  await expect(salvar()).toBeDisabled();
  await expect(page.getByText('Há alterações não salvas.')).toHaveCount(0);

  await page.goto('/portal');
  await expect(page.getByRole('heading', { name: 'Transparência municipal' })).toBeVisible({ timeout: 60_000 });
  const primaria = await page.locator('.ged-portal').evaluate((wrapper) =>
    getComputedStyle(wrapper).getPropertyValue('--ged-primary').trim().toLowerCase(),
  );
  // Os tokens do Portal saem da Paleta do PORTAL, no wrapper, não da do Sistema.
  expect(primaria).toBe('#b91c1c');
});
