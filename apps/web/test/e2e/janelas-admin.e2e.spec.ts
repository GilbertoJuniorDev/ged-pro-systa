import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { MODO_USO } from '@ged/types';

import { abrirJanela, JANELAS_ADMIN, simularRegistros } from './support/janelas-admin';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Janelas de administração com clique real: abrir, fechar sem aviso quando nada mudou, caber no
 * celular, e o formulário com Combobox e DatePicker. Os envios são interceptados; só o Modo de
 * uso muda (a Temporalidade existe no GED) e volta no fim. Precisa dos dados de exemplo: uma
 * Classe folha 010.1, um local, um Tipo documental, um perfil que ninguém tem, uma assinatura e um segundo usuário.
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;

const aviso = () => page.getByRole('dialog', { name: 'Descartar alterações?' });

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  modo = createModeSwitcher(await connectApi(context.request), ORIGINAL_MODE_FILE);
  await modo.restore();
  await modo.ensure(MODO_USO.GED);
  await refreshSession(context, MODO_USO.GED);
  await simularRegistros(page);
});

test.afterAll(async () => {
  await modo?.restore();
  await context?.close();
});

for (const alvo of JANELAS_ADMIN) {
  test(`${alvo.titulo} (${alvo.nome}): abre, cabe na tela e fecha sem aviso`, async () => {
    test.setTimeout(120_000);
    for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(viewport);
      await page.goto(alvo.rota);
      await page.waitForLoadState('networkidle');
      await alvo.preparar?.(page);

      const janela = await abrirJanela(page, alvo);
      const painel = janela.locator('[data-dialog-panel]');
      const corpo = janela.locator('[data-dialog-body]');
      if (viewport.width === 375 && alvo.tipo !== 'confirmacao') {
        await expect.poll(() => painel.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
      }
      if (alvo.tipo !== 'leitura') {
        await expect(janela.locator('button[type="submit"]')).toBeInViewport({ ratio: 1 });
      }
      await page.waitForLoadState('networkidle');
      expect(await corpo.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

      for (const fechar of [
        () => page.keyboard.press('Escape'),
        () => janela.getByRole('button', { name: 'Fechar' }).click(),
      ]) {
        if (!(await janela.isVisible())) await abrirJanela(page, alvo);
        await fechar();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(alvo.origem(page)).toBeFocused();
      }
    }
  });
}

for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  test(`Combobox e DatePicker dentro da janela, do preenchimento ao envio (${viewport.width} px)`, async () => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    const alvo = JANELAS_ADMIN.find(({ nome }) => nome === 'temporalidade');
    if (!alvo) throw new Error('Janela da Temporalidade fora do catálogo.');
    await page.goto(alvo.rota);
    await alvo.preparar?.(page);
    const janela = await abrirJanela(page, alvo);
    const suspenso = page.locator('[popover]:popover-open');

    // Esc fecha só o suspenso; nada mudou, então a janela fecharia sem aviso.
    const destinacao = janela.getByLabel('Destinação');
    const data = janela.getByLabel('Vigente desde');
    for (const campo of [destinacao, data]) {
      await campo.click();
      await expect(suspenso).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press('Escape');
      await expect(suspenso).toHaveCount(0);
      await expect(janela).toBeVisible();
      await expect(campo).toBeFocused();
    }

    await janela.getByLabel('Prazo corrente').fill('2');
    await janela.getByLabel('Prazo intermediário').fill('5');
    await janela.getByLabel('Evento de início').click();
    await suspenso.getByRole('option', { name: 'Data do documento' }).click();
    await destinacao.click();
    await suspenso.getByRole('option', { name: 'Eliminação' }).click();
    await expect(destinacao).toHaveText('Eliminação');
    await data.click();
    await suspenso.getByRole('button', { name: 'Próximo' }).click();
    await suspenso.getByRole('button', { name: '15', exact: true }).click();
    await expect(suspenso).toHaveCount(0);
    await expect(data).toHaveText(/^15\/\d{2}\/\d{4}$/);
    const dataEscolhida = await data.innerText();

    await page.keyboard.press('Escape');
    await aviso().getByRole('button', { name: 'Continuar editando' }).click();

    let falhar = true;
    let enviado: unknown;
    const rota = /\/classes\/[^/]+\/temporalidades$/;
    await page.route(rota, (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      enviado = route.request().postDataJSON();
      return route.fulfill({
        status: falhar ? 500 : 201,
        headers: { 'access-control-allow-origin': '*' },
        json: falhar
          ? { success: false, error: { code: 'X', message: 'Falha simulada', statusCode: 500 } }
          : { success: true, data: {} },
      });
    });
    const publicar = janela.getByRole('button', { name: 'Publicar versão' });
    await publicar.click();
    await page.locator('[data-sonner-toast]').filter({ hasText: 'Falha simulada' }).click();
    await expect(janela.getByLabel('Prazo corrente')).toHaveValue('2');
    await expect(destinacao).toHaveText('Eliminação');
    await expect(data).toHaveText(dataEscolhida);

    falhar = false;
    await publicar.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(alvo.origem(page)).toBeFocused();
    expect(enviado).toMatchObject({
      prazoCorrente: 2,
      prazoIntermediario: 5,
      eventoInicio: 'DATA_DOCUMENTO',
      destinacao: 'ELIMINACAO',
      vigenteDesde: dataEscolhida.split('/').reverse().join('-'),
    });
    await page.unroute(rota);
  });
}
