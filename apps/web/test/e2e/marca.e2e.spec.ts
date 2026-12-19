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

  test('a versão branca é vazada: o fundo aparece no meio do símbolo', async ({ page }) => {
    await page.goto('/login');
    const alpha = await page.evaluate(async () => {
      const image = new Image();
      image.src = '/brand/isotipo-branco.png';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context?.drawImage(image, 0, 0);
      return context?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3];
    });

    expect(alpha).toBe(0);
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

  // O salto vem de a fonte reserva ter outra largura: as linhas quebram em outro lugar. Medir a
  // largura pega isso mesmo quando, por acaso, nenhum texto da tela muda de linha.
  for (const { role, tag, family } of [
    { role: 'títulos', tag: 'h2', family: 'Sora' },
    { role: 'textos', tag: 'p', family: 'Plus Jakarta Sans' },
  ]) {
    test(`${role} ocupam quase o mesmo espaço antes e depois de a fonte chegar`, async ({ page }) => {
      let releaseFonts: () => void = () => undefined;
      const fontsReleased = new Promise<void>((resolve) => (releaseFonts = resolve));
      await page.route('**/*.woff2', async (route) => {
        await fontsReleased;
        await route.continue();
      });

      const isLoaded = () =>
        page.evaluate(
          (name) =>
            [...document.fonts].some((f) => f.family.replace(/["']/g, '') === name && f.status === 'loaded'),
          family,
        );
      const probeWidth = () =>
        page.evaluate((name) => {
          const probe = document.createElement(name);
          probe.textContent = 'Gestão Inteligente de Documentos, protocolo e classificação';
          probe.style.cssText = 'position:absolute;white-space:nowrap;font-size:40px';
          document.body.append(probe);
          const { width } = probe.getBoundingClientRect();
          probe.remove();
          return width;
        }, tag);

      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h2').first()).toBeVisible();
      const before = await probeWidth();
      expect(await isLoaded(), 'a medida de antes precisa usar a fonte reserva').toBe(false);

      releaseFonts();
      await expect.poll(isLoaded).toBe(true);
      const after = await probeWidth();

      expect(after).not.toBe(before);
      expect(Math.abs(after - before) / after).toBeLessThan(0.04);
    });
  }
});
