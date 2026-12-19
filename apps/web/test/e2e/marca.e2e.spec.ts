import { expect, test, type Page } from '@playwright/test';

/**
 * Marca da Systa para quem ainda não entrou: nome, rodapé, favicon, versões por fundo e fontes.
 * Só leitura e sem login. Requer a web e a API de pé.
 */

const PRODUCT = 'Systa GED Pro';
const FOOTER = '© 2026 Systa Marketing e Tecnologia';
const COLOR_MARK = 'img[src="/brand/isotipo.png"]';
const WHITE_MARK = 'img[src="/brand/isotipo-branco.png"]';

const PUBLIC_PAGES = [
  { path: '/login', title: `Entrar — ${PRODUCT}` },
  { path: '/reset-password', title: `Redefinir senha — ${PRODUCT}` },
  { path: '/sessao-expirada', title: `Sessão expirada — ${PRODUCT}` },
  { path: '/portal', title: `Portal de Documentos Públicos — ${PRODUCT}` },
] as const;

async function chooseTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((value) => window.localStorage.setItem('theme', value), theme);
}

/** Família realmente aplicada, sem aspas nem a fonte reserva. */
function firstFont(page: Page, selector: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily.split(',')[0]?.replace(/["']/g, '') ?? '');
}

for (const { path, title } of PUBLIC_PAGES) {
  test(`${path} mostra o nome do produto e o rodapé da Systa`, async ({ page }) => {
    await page.goto(path);

    await expect(page).toHaveTitle(title);
    await expect(page.getByText(PRODUCT, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(FOOTER)).toBeVisible();
  });
}

test.describe('Arquivos da marca sem login', () => {
  test('o favicon é o isotipo e carrega', async ({ page, request }) => {
    await page.goto('/login');
    const href = await page.locator('link[rel="icon"]').getAttribute('href');
    expect(href).toBe('/brand/isotipo.png');

    for (const file of ['/brand/isotipo.png', '/brand/isotipo-branco.png']) {
      const response = await request.get(file, { maxRedirects: 0 });
      expect(response.status(), file).toBe(200);
      expect(response.headers()['content-type'], file).toContain('image/png');
    }
  });

  for (const path of ['/', '/documents', '/admin/users', '/brand', '/brand/qualquer', '/brand/a/isotipo.png']) {
    test(`${path} continua exigindo login`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(307);
      expect(response.headers()['location']).toContain('/login');
    });
  }
});

test.describe('Versão do logotipo por fundo', () => {
  test('login: colorido no Tema claro, branco no escuro', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator(COLOR_MARK)).toBeVisible();
    await expect(page.locator(WHITE_MARK)).toBeHidden();

    await chooseTheme(page, 'dark');
    await page.reload();
    await expect(page.locator(WHITE_MARK)).toBeVisible();
    await expect(page.locator(COLOR_MARK)).toBeHidden();
  });

  test('Portal: sempre colorido, porque o fundo é sempre claro', async ({ page }) => {
    await chooseTheme(page, 'dark');
    await page.goto('/portal');

    await expect(page.locator(COLOR_MARK)).toBeVisible();
    await expect(page.locator(WHITE_MARK)).toBeHidden();
  });
});

test.describe('Fontes', () => {
  test('títulos em Sora e textos em Plus Jakarta Sans, servidas pelo próprio app', async ({ page, baseURL }) => {
    const fontHosts = new Set<string>();
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fontHosts.add(new URL(request.url()).origin);
    });
    await page.goto('/login');
    await page.evaluate(() => document.fonts.ready);

    expect(await firstFont(page, 'h2')).toBe('Sora');
    expect(await firstFont(page, 'label')).toBe('Plus Jakarta Sans');
    const loaded = await page.evaluate(() =>
      [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replace(/["']/g, '')),
    );
    expect(loaded).toEqual(expect.arrayContaining(['Sora', 'Plus Jakarta Sans']));
    expect([...fontHosts]).toEqual([new URL(baseURL ?? '').origin]);
  });

  for (const path of ['/login', '/portal']) {
    test(`${path} não salta quando as fontes chegam atrasadas`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'layout-shift só existe no Chromium.');
      let releaseFonts: () => void = () => undefined;
      const fontsReleased = new Promise<void>((resolve) => (releaseFonts = resolve));
      await page.route('**/*.woff2', async (route) => {
        await fontsReleased;
        await route.continue();
      });

      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1, h2').first()).toBeVisible();
      // As animações de entrada acabam antes da medida: só a troca de fonte conta.
      await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
      await page.evaluate(() => {
        const state = window as unknown as { shift: number };
        state.shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) state.shift += (entry as unknown as { value: number }).value;
        }).observe({ type: 'layout-shift' });
      });

      releaseFonts();
      await page.waitForFunction(() => [...document.fonts].some((f) => f.family.includes('Sora') && f.status === 'loaded'));
      await page.evaluate(() => document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))));

      expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.02);
    });
  }
});
