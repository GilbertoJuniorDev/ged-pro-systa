import { expect, test, type Page } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';

/**
 * Numa máquina ou rede lenta, a tela aparece antes de estar viva. Aqui os scripts dela só chegam depois de a
 * pessoa escrever ou anexar, e nada disso se perde. Não grava nada.
 */

test.beforeEach(async ({ page }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(120_000);
  await loginAsAdmin(page);
});

/** Abre a tela sem os scripts; o que devolve os deixa chegar. */
async function abrirSemVida(page: Page, rota: string): Promise<() => Promise<void>> {
  let liberar = (): void => undefined;
  const liberados = new Promise<void>((resolve) => { liberar = resolve; });
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await liberados;
    await route.continue();
  });
  await page.goto(rota, { waitUntil: 'commit' });
  return async () => {
    liberar();
    await page.waitForLoadState('networkidle');
  };
}

test('a busca escrita antes de a tela estar viva vale', async ({ page }) => {
  const daBusca = page.waitForResponse((r) => /\/dossies\?.*search=Processo/.test(r.url()), { timeout: 60_000 });
  const darVida = await abrirSemVida(page, '/documents?view=dossies');
  const busca = page.getByPlaceholder(/^Buscar/);
  await busca.click();
  await page.keyboard.type('Processo');

  await darVida();

  await daBusca;
  await expect(busca).toHaveValue('Processo');
  await expect(busca).toBeFocused();
  await expect(page).toHaveURL(/[?&]q=Processo/);
});

test('o que se escreve e se anexa num protocolo antes de a tela estar viva fica', async ({ page }) => {
  const darVida = await abrirSemVida(page, '/documents/upload');
  const main = page.getByRole('main');
  await main.getByLabel(/^Nome/).fill('Contrato de exemplo');
  await main.getByLabel(/^Descrição/).fill('Escrita cedo');
  await main.locator('input[type=file]').setInputFiles({
    name: 'outro.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4'),
  });

  await darVida();

  await expect(main.getByText('outro.pdf')).toBeVisible();
  // O nome escrito é da pessoa: o do anexo não o troca.
  await expect(main.getByLabel(/^Nome/)).toHaveValue('Contrato de exemplo');
  await expect(main.getByLabel(/^Descrição/)).toHaveValue('Escrita cedo');
});
