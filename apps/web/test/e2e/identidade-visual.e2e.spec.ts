import { expect, test, type Page } from '@playwright/test';

/**
 * Base visual (ADR 0004) no navegador: Tema inicial e preferências do sistema operacional.
 * Só leitura e sem login. O contraste é provado em `packages/@ged/utils/src/theme-brand.spec.ts`.
 */

const htmlClass = (page: Page) => page.locator('html');

/** Cartão de vidro com uma transição, solto na página de login. */
async function mountGlassCard(page: Page): Promise<void> {
  await page.evaluate(() => {
    const card = document.createElement('div');
    card.id = 'cartao-vidro';
    card.className = 'glass transition-colors animate-fade-in';
    document.body.append(card);
  });
}

function cardStyle(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.getElementById('cartao-vidro') ?? document.body);
    return {
      background: style.backgroundColor,
      blur: style.backdropFilter,
      animation: style.animationName,
      transitionSeconds: parseFloat(style.transitionDuration),
    };
  });
}

async function emulate(page: Page, transparency: string, motion: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-transparency', value: transparency },
      { name: 'prefers-reduced-motion', value: motion },
    ],
  });
}

test.describe('Tema inicial', () => {
  test('é o claro para quem nunca escolheu, mesmo com o sistema operacional no escuro', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/login');

    await expect(htmlClass(page)).toHaveClass(/(^|\s)light(\s|$)/);
    expect(await page.evaluate(() => window.localStorage.getItem('theme'))).toBeNull();
  });

  test('mantém a escolha salva', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('theme', 'dark'));
    await page.goto('/login');

    await expect(htmlClass(page)).toHaveClass(/(^|\s)dark(\s|$)/);
  });
});

test.describe('Preferências do sistema operacional', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'A emulação usa o protocolo do Chromium.');

  test('sem preferência, o vidro é translúcido e desfocado', async ({ page }) => {
    await page.goto('/login');
    await emulate(page, 'no-preference', 'no-preference');
    await mountGlassCard(page);

    const style = await cardStyle(page);
    expect(style.background).toMatch(/^rgba\(255, 255, 255, 0\.\d+\)$/);
    expect(style.blur).toContain('blur');
    expect(style.animation).toBe('fadeIn');
    // O next-themes suspende as transições por um instante ao aplicar o Tema.
    await expect.poll(async () => (await cardStyle(page)).transitionSeconds).toBeCloseTo(0.15);
  });

  test('com transparência reduzida, o vidro vira fundo sólido', async ({ page }) => {
    await page.goto('/login');
    await emulate(page, 'reduce', 'no-preference');
    await mountGlassCard(page);

    const style = await cardStyle(page);
    expect(style.background).toBe('rgb(255, 255, 255)');
    expect(style.blur).toBe('none');
  });

  test('com movimento reduzido, animações e transições desligam', async ({ page }) => {
    await page.goto('/login');
    await emulate(page, 'no-preference', 'reduce');
    await mountGlassCard(page);

    const style = await cardStyle(page);
    expect(style.animation).toBe('none');
    expect(style.transitionSeconds).toBeLessThan(0.001);
  });
});
