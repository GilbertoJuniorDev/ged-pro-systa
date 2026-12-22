import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO, type ModoUso } from '@ged/types';

import { JANELAS_ACERVO, simularCampos, type JanelaAcervo } from './support/janelas-acervo';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import type { ItemIds } from './support/visual-screens';
import { ORIGINAL_MODE_FILE, VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Janelas do Acervo e do Portal com clique real, nos dois Modos de uso: fechar sem aviso quando
 * nada mudou, caber no celular, perguntar antes de descartar e continuar aberta quando o envio
 * falha. Mede o contraste da janela aberta nos dois Temas e grava os prints. Todo envio é
 * recusado pelo teste: só o Modo de uso muda, e volta no fim.
 */

test.describe.configure({ mode: 'serial' });

const LARGURAS = [375, 768, 1024, 1440] as const;
const alturaPara = (width: number) => (width < 768 ? 667 : 800);
const CELULAR = { width: 375, height: 667 };
const MESA = { width: 1280, height: 800 };
// O aviso (toast) já foi conferido quando a medição começa, e taparia o título no celular.
const CONGELAR = `nextjs-portal, [data-sonner-toaster] { display: none !important; }
  *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`;

const avisoEm = (page: Page) => page.getByRole('dialog', { name: 'Descartar alterações?' });

/** Contraste e largura da janela aberta, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(page: Page, janela: Locator, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({ content: CONGELAR });
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: alturaPara(width) });
    for (const tema of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, tema);
      const caso = `${nome}--${width}--${tema}`;
      const corpo = janela.locator('[data-dialog-body]');
      expect(await corpo.evaluate((el) => el.scrollWidth - el.clientWidth), caso).toBeLessThanOrEqual(1);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include('[data-dialog-panel]').analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `janela-${caso}.png`) });
    }
  }
}

async function conferirFormato(page: Page, janela: Locator, telaCheia: boolean): Promise<void> {
  const tamanho = page.viewportSize();
  if (telaCheia && tamanho?.width === CELULAR.width) {
    await expect.poll(() => janela.locator('[data-dialog-panel]').boundingBox()).toEqual({ x: 0, y: 0, ...tamanho });
  }
  expect(await janela.evaluate((el) => el.matches(':modal'))).toBe(true); // página atrás inerte
  await expect(janela.locator('button[type="submit"]')).toBeInViewport({ ratio: 1 });
}

/** Fecha por Esc, X e toque fora, sem aviso, e devolve o foco à origem. */
async function fecharSemAviso(
  page: Page,
  janela: Locator,
  origem: Locator,
  abrir: () => Promise<void>,
  telaCheia: boolean,
): Promise<void> {
  const formas = [
    () => page.keyboard.press('Escape'),
    () => janela.getByRole('button', { name: 'Fechar' }).click(),
    // Em tela cheia não existe "fora".
    ...(telaCheia && page.viewportSize()?.width === CELULAR.width ? [] : [() => page.mouse.click(5, 5)]),
  ];
  for (const fechar of formas) {
    if (!(await janela.isVisible())) await abrir();
    await expect(janela).toBeVisible();
    await fechar();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(origem).toBeFocused();
  }
}

test.describe('Acervo', () => {
  let context: BrowserContext;
  let page: Page;
  let modo: ModeSwitcher | undefined;
  let itens: ItemIds;

  test.beforeAll(async ({ browser }) => {
    test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
    test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
    context = await browser.newContext({ viewport: MESA });
    context.setDefaultNavigationTimeout(120_000);
    context.setDefaultTimeout(15_000);
    page = await context.newPage();
    await loginAsAdmin(page);
    const api = await connectApi(context.request);
    itens = await api.findItems();
    modo = createModeSwitcher(api, ORIGINAL_MODE_FILE);
    await modo.restore();
    await page.route(new RegExp(`^${api.url}/`), (route) =>
      ['GET', 'OPTIONS', 'HEAD'].includes(route.request().method())
        ? route.fallback()
        : route.fulfill({
            status: 500,
            headers: { 'access-control-allow-origin': '*' },
            json: { success: false, error: { code: 'X', message: 'Falha simulada', statusCode: 500 } },
          }),
    );
  });

  test.afterAll(async () => {
    await modo?.restore();
    await context?.close();
  });

  async function verificar(alvo: JanelaAcervo, nome: string): Promise<void> {
    const rota = alvo.rota.replace(/\[(documentoId|arquivoId)\]/, (_, id: 'documentoId' | 'arquivoId') => itens[id] ?? '');
    const origem = page.locator('main').getByRole('button', { name: alvo.botao, exact: true }).first();
    const janela = page.getByRole('dialog', { name: alvo.titulo, exact: true });
    const telaCheia = alvo.preencher !== undefined;
    const abrir = async () => {
      await origem.click();
      if (alvo.acao) await page.getByRole('menuitem', { name: alvo.acao, exact: true }).click();
      await expect(janela).toBeVisible();
    };

    if (alvo.simular) await simularCampos(page, alvo.simular);
    await page.setViewportSize(MESA);
    await page.goto(rota);
    for (const tamanho of [CELULAR, MESA]) {
      await page.setViewportSize(tamanho);
      await abrir();
      await page.waitForLoadState('networkidle'); // o que chega depois não conta como alteração
      await conferirFormato(page, janela, telaCheia);
      await fecharSemAviso(page, janela, origem, abrir, telaCheia);
    }

    await abrir();
    await alvo.preencher?.(janela, page);
    await janela.locator('button[type="submit"]').click();
    await page.locator('[data-sonner-toast]').filter({ hasText: 'Falha simulada' }).first().click();
    await expect(janela).toBeVisible();
    if (alvo.digitado) await expect(alvo.digitado(janela)).toHaveValue(alvo.valor ?? '');
    await medir(page, janela, nome);

    await page.keyboard.press('Escape');
    if (alvo.preencher) {
      await avisoEm(page).getByRole('button', { name: 'Continuar editando' }).click();
      await page.keyboard.press('Escape');
      await avisoEm(page).getByRole('button', { name: 'Descartar' }).click();
    }
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(origem).toBeFocused();
    if (alvo.simular) await page.unroute(alvo.simular.api);
  }

  for (const modoUso of [MODO_USO.RED, MODO_USO.GED] as readonly ModoUso[]) {
    test(`passa ao modo ${modoUso}`, async () => {
      await modo?.ensure(modoUso);
      await refreshSession(context, modoUso);
    });
    for (const alvo of JANELAS_ACERVO.filter((item) => !item.modo || item.modo === modoUso)) {
      test(`${modoUso}: ${alvo.nome} fecha, avisa e sobrevive à falha`, async () => {
        test.setTimeout(150_000);
        await verificar(alvo, `${alvo.nome}--${modoUso.toLowerCase()}`);
      });
    }
  }
});

test.describe('Portal, visitante anônimo', () => {
  const EDITAL = {
    id: 'b7f1a1de-0000-4000-8000-000000000001', nome: `Edital de licitação ${'com nome comprido '.repeat(6)}`, descricao: null,
    arquivoNome: 'edital.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 2048, classe: null, destaque: false,
    exigeCadastro: true, createdAt: '2026-06-15T12:00:00Z',
  };

  test('cadastro para download: fecha, avisa, sobrevive à falha e baixa', async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: MESA }); // sem sessão
    context.setDefaultTimeout(15_000);
    const page = await context.newPage();
    const cabecalhos = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    let falhar = true;
    let enviado: unknown;
    let baixado = '';
    await page.route(/:\d+\/public\/documents/, (route) => {
      const url = new URL(route.request().url());
      const responder = (data: unknown) => route.fulfill({ headers: cabecalhos, json: { success: true, data } });
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cabecalhos });
      if (url.pathname.endsWith('/acesso')) {
        enviado = route.request().postDataJSON();
        return falhar
          ? route.fulfill({
              status: 500,
              headers: cabecalhos,
              json: { success: false, error: { code: 'X', message: 'Falha simulada', statusCode: 500 } },
            })
          : responder({ downloadToken: 'token' });
      }
      if (url.pathname.endsWith('/download')) {
        baixado = url.pathname;
        return route.fulfill({ headers: cabecalhos, contentType: 'application/pdf', body: 'pdf' });
      }
      if (/\/(classes|destaques|recentes)$/.test(url.pathname)) return responder([]);
      return responder({ data: [EDITAL], total: 1, page: 1, limit: 12 });
    });

    await page.goto('/portal', { timeout: 120_000 });
    const origem = page.getByRole('button', { name: 'Baixar' }).first();
    const janela = page.getByRole('dialog', { name: 'Cadastro para download' });
    for (const tamanho of [CELULAR, MESA]) {
      await page.setViewportSize(tamanho);
      await origem.click();
      await conferirFormato(page, janela, true);
      await expect(janela.getByLabel(/^Nome/)).toBeFocused();
      await fecharSemAviso(page, janela, origem, () => origem.click(), true);
    }

    await page.setViewportSize(CELULAR);
    await origem.click();
    await janela.getByRole('button', { name: 'Cadastrar e baixar' }).click();
    await expect(janela.getByText('Informe o e-mail')).toBeVisible();
    await janela.getByLabel(/^Nome/).fill('Maria Silva');
    await janela.getByLabel(/^E-mail/).fill('maria@exemplo.com');
    await janela.getByLabel(/^CPF/).fill('52998224725');
    await janela.getByRole('button', { name: 'Cadastrar e baixar' }).click();
    await page.locator('[data-sonner-toast]').filter({ hasText: 'Falha simulada' }).first().click();
    await expect(janela.getByLabel(/^CPF/)).toHaveValue('529.982.247-25');
    await page.keyboard.press('Escape');
    await expect(avisoEm(page)).toBeVisible();
    // O Portal é sempre claro, com a Paleta dele: a janela e o aviso não seguem o Tema do sistema.
    const cores = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-dialog-panel], [data-dialog-footer] button')].map((el) => {
          const { backgroundColor, color } = getComputedStyle(el);
          return [backgroundColor, color];
        }),
      );
    await page.addStyleTag({ content: CONGELAR });
    const noClaro = await cores();
    await page.evaluate(() => document.documentElement.classList.replace('light', 'dark'));
    expect(await cores()).toEqual(noClaro);
    await medir(page, avisoEm(page), 'portal-descartar');
    await avisoEm(page).getByRole('button', { name: 'Continuar editando' }).click();
    await medir(page, janela, 'portal-cadastro');

    falhar = false;
    await janela.getByRole('button', { name: 'Cadastrar e baixar' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(enviado).toEqual({ nome: 'Maria Silva', email: 'maria@exemplo.com', documento: '52998224725', tipoDocumento: 'CPF' });
    await expect.poll(() => baixado).toContain(EDITAL.id);
    await context.close();
  });
});
