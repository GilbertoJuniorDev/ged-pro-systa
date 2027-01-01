import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';

/**
 * Alvos de toque no celular: em cada tela, e em três janelas de formulário, todo controle tem ao
 * menos 44 px de altura e de largura, inclusive no calendário aberto e na busca preenchida. Nada é
 * gravado. Precisa do modo GED e de E2E_DEPARTMENT com Documentos. Faz 1 login. A gaveta e a Tarja
 * abertas são medidas nos testes delas.
 */

const TELAS = [
  '/', '/documents?view=arquivos', '/documents?view=dossies', '/documents?view=documentos', '/documents?view=avulsos',
  '/documents/arquivos', '/documents/upload', '/documents/classificar-documentos', '/documents/transferencias',
  '/documents/avaliacao', '/documents/recolhimento', '/documents/eliminacao',
  '/documents/exclusoes-pendentes', '/documents/lixeira', '/documents/classificacao', '/documents/temporalidade',
  '/configuracoes', '/configuracoes/assinatura', '/admin/tipos-documentais', '/admin/enderecamento',
  '/admin/departamentos', '/admin/users', '/admin/users/new', '/admin/aparencia', '/admin/aparencia?aba=portal',
  '/admin/empresa', '/admin/empresa?aba=modo-uso', '/admin/empresa?aba=comissao', '/admin/audit-logs', '/admin/perfis',
  '/admin/assinatura', '/admin/logs', '/sobre', '/portal',
] as const;

let context: BrowserContext;
let page: Page;

/** Controles à vista com menos de 44 px, com o tamanho e o nome. */
function pequenos(): Promise<readonly string[]> {
  return page.evaluate(() => {
    const controles = 'a[href], button, input, select, textarea, [role="button"], [role="treeitem"], summary';
    // Ficam de fora: a ferramenta do servidor de desenvolvimento; link no meio de um texto; e o
    // que abre a linha de uma lista, porque ali o alvo é o cartão inteiro.
    const fora = 'nextjs-portal *, p a, [data-row-opener]';
    return [...document.querySelectorAll<HTMLElement>(controles)].flatMap((el) => {
      if (el.matches(fora) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
      const rotulo = el.closest('label') ?? (el instanceof HTMLInputElement ? el.labels?.[0] : undefined);
      const noRotulo = rotulo && el instanceof HTMLInputElement && ['checkbox', 'radio', 'file', 'color'].includes(el.type);
      const { width, height } = (noRotulo ? rotulo : el).getBoundingClientRect();
      if (width <= 1) return []; // só para leitor de tela
      // A área de toque pode ir além do desenho, num pseudo-elemento.
      const areas = ['::before', '::after'].map((pseudo) => getComputedStyle(el, pseudo)).filter((s) => s.content !== 'none' && s.position === 'absolute');
      const largura = Math.max(width, ...areas.map((s) => parseFloat(s.width) || 0));
      const altura = Math.max(height, ...areas.map((s) => parseFloat(s.height) || 0));
      if (Math.min(largura, altura) >= 43.5) return [];
      const nome = el.getAttribute('aria-label') ?? (el instanceof HTMLInputElement ? el.labels?.[0]?.innerText : el.innerText);
      return [`${Math.round(largura)}x${Math.round(altura)} <${el.tagName.toLowerCase()}> ${nome ?? ''}`];
    });
  });
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000);
  context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
});

test.afterAll(async () => {
  await context?.close();
});

test('todo controle tem ao menos 44 px, e nenhuma tela rola para o lado', async () => {
  test.setTimeout(480_000);
  const achados: Record<string, readonly string[]> = {};
  for (const tela of TELAS) {
    await page.goto(tela);
    await page.waitForLoadState('networkidle');
    const daTela = [...(await pequenos())];
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) daTela.push('rolagem lateral');
    if (daTela.length > 0) achados[tela] = daTela;
  }
  expect(achados).toEqual({});
});

for (const [tela, botao] of [
  ['/documents?view=dossies', 'Novo Dossiê'],
  ['/documents?view=arquivos', 'Novo Arquivo'],
  ['/admin/perfis', 'Novo perfil do departamento'],
] as const) {
  test(`na janela ${botao}, também`, async () => {
    test.setTimeout(120_000);
    await page.goto(tela);
    await page.getByRole('button', { name: botao }).tap();
    await expect(page.getByRole('dialog', { name: botao })).toBeVisible();
    await page.waitForLoadState('networkidle');
    // A janela abre crescendo: medir só no tamanho final.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    expect(await pequenos()).toEqual([]);
  });
}

test('no calendário, em cada visão, e na busca preenchida, também', async () => {
  test.setTimeout(120_000);
  await page.goto('/documents/upload');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /^Data do documento/ }).tap();
  const calendario = page.locator('[popover]').filter({ has: page.getByRole('button', { name: 'Alternar visualização do calendário' }) });
  await expect(calendario).toBeInViewport({ ratio: 1 });
  for (const visao of ['dias', 'meses', 'anos']) {
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    expect(await pequenos(), visao).toEqual([]);
    expect(await calendario.evaluate((el) => el.scrollWidth - el.clientWidth), visao).toBeLessThanOrEqual(0);
    await calendario.getByRole('button', { name: 'Alternar visualização do calendário' }).tap();
  }

  await page.goto('/documents/lixeira');
  await page.getByRole('textbox', { name: /Buscar/ }).fill('nada');
  await expect(page.getByRole('button', { name: 'Limpar busca' })).toBeVisible();
  expect(await pequenos()).toEqual([]);
});
