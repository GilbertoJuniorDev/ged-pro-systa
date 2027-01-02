import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO } from '@ged/types';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Indicadores do Dashboard, com cliques reais: cada número é o total da lista que o cartão abre.
 * Nada é gravado. Precisa de itens no departamento (`E2E_DEPARTMENT`).
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;

const cartao = (nome: string): Locator =>
  page.getByRole('list', { name: 'Indicadores' }).getByRole('listitem', { name: nome, exact: true });

/** O indicador de Transferências, que conta documentos; a lista dela é por Dossiê ou avulso. */
const aptosDaTela = (): Locator => page.getByRole('link', { name: /^Aptos/ });

/** Número do cartão: a linha que só tem ele. */
async function valor(nome: string, onde = cartao(nome)): Promise<number> {
  const linhas = (await onde.innerText()).split('\n').map((linha) => linha.trim());
  const numero = linhas.find((linha) => /^[\d.]+$/.test(linha));
  if (numero === undefined) throw new Error(`"${nome}" sem número: ${linhas.join(' | ')}`);
  return Number(numero.replaceAll('.', ''));
}

/** Soma dos totais que as listas da tela aberta dizem na paginação; vazia, não há paginação. */
async function totalDasListas(): Promise<number> {
  const paginas = await page.getByText(/^\d+ \S.* · Página/).allInnerTexts();
  return paginas.reduce((soma, texto) => soma + Number.parseInt(texto, 10), 0);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  modo = createModeSwitcher(await connectApi(context.request), ORIGINAL_MODE_FILE);
  await modo.restore();
});

test.afterAll(async () => {
  await modo?.restore();
  await context?.close();
});

const ATALHOS = {
  [MODO_USO.GED]: {
    Arquivos: '/documents/arquivos',
    Documentos: '/documents?view=documentos',
    'Fase Corrente': '/documents?view=documentos&fase=CORRENTE',
    'Pendentes de classificação': '/documents/classificar-documentos',
    'Aptos para transferência': '/documents/transferencias?aptos=1',
    Vencidos: '/documents?view=documentos&validade=VENCIDOS',
  },
  [MODO_USO.RED]: {
    Arquivos: '/documents/arquivos',
    Documentos: '/documents?view=documentos',
    Vencidos: '/documents?view=documentos&validade=VENCIDOS',
    Confidenciais: '/documents?view=documentos&conf=CONFIDENCIAIS',
  },
} as const;

for (const modoUso of [MODO_USO.GED, MODO_USO.RED]) {
  test(`${modoUso}: cada cartão abre a lista que ele conta`, async () => {
    test.setTimeout(240_000);
    await passarAoModo(context, modo, modoUso);

    for (const [nome, destino] of Object.entries(ATALHOS[modoUso])) {
      await page.goto('/');
      const esperado = await valor(nome);
      // No meio do cartão, longe do texto do atalho: o cartão inteiro é clicável.
      await cartao(nome).click({ position: { x: 30, y: 70 } });
      await page.waitForURL((url) => url.pathname + url.search === destino);
      if (nome === 'Aptos para transferência') {
        await expect(aptosDaTela()).toContainText(/\d/);
        expect(await valor('Aptos', aptosDaTela())).toBe(esperado);
        continue;
      }
      await expect.poll(totalDasListas, { message: `${nome} no ${modoUso}`, timeout: 15_000 }).toBe(esperado);
    }
  });
}

test('no GED, Aguardando destinação e Armazenamento não levam a lugar nenhum', async () => {
  await passarAoModo(context, modo, MODO_USO.GED);
  await page.goto('/');
  for (const nome of ['Aguardando destinação', 'Armazenamento']) {
    await expect(cartao(nome)).toBeVisible();
    await expect(cartao(nome).getByRole('link')).toHaveCount(0);
  }
  await expect(cartao('Armazenamento')).toContainText('Da empresa inteira');
});

test('em Transferências, "Mostrar apenas aptos" fica no endereço e vale depois da recarga', async () => {
  await page.goto('/documents/transferencias');
  const soAptos = page.getByRole('checkbox', { name: 'Mostrar apenas aptos' });
  await expect(soAptos).not.toBeChecked();
  await soAptos.click();
  await expect(page).toHaveURL(/\?aptos=1$/);
  await page.reload();
  await expect(soAptos).toBeChecked();
  await soAptos.click();
  await expect(page).not.toHaveURL(/aptos/);
});
