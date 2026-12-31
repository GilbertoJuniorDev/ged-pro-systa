import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO, type DocumentDto, type PaginatedResult } from '@ged/types';

import { departamentoDaSessao, pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Documentos e Avulsos no Acervo, com cliques reais: os indicadores dizem o total da lista que
 * abrem, o endereço filtrado sobrevive à recarga, e os atos ficam no menu da linha. Nada é
 * gravado. Precisa de documentos vencidos, de mais de uma página de documentos e de um avulso sem
 * Classe no departamento (`E2E_DEPARTMENT`).
 */

test.describe.configure({ mode: 'serial' });

const ABA = '/documents?view=documentos';
const INDICADORES = ['Total', 'Válidos', 'Vencidos', 'Confidenciais'] as const;

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';

const indicador = (nome: string): Locator =>
  page.getByRole('region', { name: 'Indicadores dos documentos' }).getByRole('link', { name: new RegExp(`^${nome}`) });

/** Número do indicador, depois de carregado. */
async function valor(nome: string): Promise<number> {
  await expect(indicador(nome)).toHaveText(/\d/);
  return Number(/[\d.]+/.exec(await indicador(nome).innerText())?.[0].replace('.', ''));
}

/** Total que a própria lista diz, na paginação; zero quando ela está vazia. */
async function totalDaLista(): Promise<number> {
  const pagina = page.getByText(/\d+ documentos?( avulsos?)? · Página/);
  await expect(pagina.or(page.getByText('Nenhum documento', { exact: false })).first()).toBeVisible();
  return (await pagina.count()) === 0 ? 0 : Number.parseInt(await pagina.innerText(), 10);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const api = await connectApi(context.request);
  apiUrl = api.url;
  modo = createModeSwitcher(api, ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(context, modo, MODO_USO.GED);
});

test.afterAll(async () => {
  await modo?.restore();
  await context?.close();
});

test('os totais são gerais: não mudam na página 2', async () => {
  await page.goto(ABA);
  const antes = await Promise.all(INDICADORES.map(valor));
  expect(antes[0]).toBe(await totalDaLista());
  expect(antes[0]).toBe((antes[1] ?? 0) + (antes[2] ?? 0));

  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  expect(await Promise.all(INDICADORES.map(valor))).toEqual(antes);
});

for (const filtro of ['', '&conf=RESTRITO', '&q=nota']) {
  test(`cada indicador abre uma lista com o total que ele diz (${filtro || 'sem filtro'})`, async () => {
    test.setTimeout(90_000);
    for (const nome of INDICADORES) {
      await page.goto(ABA + filtro);
      const esperado = await valor(nome);
      await indicador(nome).click();
      await expect(indicador(nome)).toHaveAttribute('aria-current', 'true');
      await expect.poll(totalDaLista).toBe(esperado);
    }
  });
}

test('Vencidos tem endereço próprio, que vale depois da recarga, e clicar de novo o tira', async () => {
  await page.goto(ABA);
  const vencidos = await valor('Vencidos');
  expect(vencidos).toBeGreaterThan(0);
  await indicador('Vencidos').click();
  await expect(page).toHaveURL(/validade=VENCIDOS/);
  await page.reload();

  await expect(indicador('Vencidos')).toHaveAttribute('aria-current', 'true');
  const linhas = page.getByRole('table', { name: 'Documentos' }).locator('tbody').getByRole('row');
  await expect(linhas).toHaveCount(vencidos);
  for (const linha of await linhas.all()) await expect(linha).toContainText('Vencido');

  await indicador('Vencidos').click();
  await expect(page).not.toHaveURL(/validade/);
});

test('um valor inválido no endereço vale como nenhum, e uma página que não existe vai para a última', async () => {
  await page.goto(ABA);
  const total = await totalDaLista();
  await page.goto(`${ABA}&validade=ontem&fase=X&conf=Y&classe=1&filtroDossie=2`);
  expect(await totalDaLista()).toBe(total);
  await page.goto(`${ABA}&page=999`);
  await expect(page).not.toHaveURL(/page=999/);
  await expect(page.locator('tbody').getByRole('row').first()).toBeVisible();
});

test('filtra por Dossiê, entra nele pela linha e volta pela trilha com o filtro', async () => {
  await page.goto(ABA);
  await page.getByRole('button', { name: 'Dossiê', exact: true }).click();
  const opcao = page.getByRole('option').nth(1);
  const dossie = (await opcao.innerText()).trim();
  await opcao.click();
  await expect(page).toHaveURL(/filtroDossie=/);

  const trilha = page.getByRole('navigation', { name: 'Trilha de navegação' });
  await expect(page.getByRole('button', { name: 'Dossiê', exact: true })).toContainText(dossie);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Dossiê', exact: true })).toContainText(dossie);

  await page.goto(`${ABA}&validade=VALIDOS`);
  await page.locator('tbody').getByRole('link').and(page.locator('[href*="dossie="]')).first().click();
  await expect(page).toHaveURL(/[?&]dossie=/);
  await trilha.getByRole('link', { name: 'Documentos' }).click();
  await expect(page).not.toHaveURL(/[?&]dossie=/);
  await expect(page).toHaveURL(/validade=VALIDOS/);
});

test('entrar num Dossiê limpa a busca da lista, e a trilha a traz de volta', async () => {
  await page.goto('/documents?view=avulsos&avulsos=dossies');
  const dossie = page.locator('tbody').getByRole('link').first();
  const nome = (await dossie.innerText()).trim();
  const busca = page.getByPlaceholder(/^Buscar por nome/);
  await busca.fill(nome);
  await expect(page).toHaveURL(/[?&]q=/);

  await page.locator('tbody').getByRole('link', { name: nome }).first().click();
  await expect(page).toHaveURL(/[?&]dossie=/);
  await expect(busca).toHaveValue('');
  await busca.fill('nada com este nome');
  await expect(page).toHaveURL(/[?&]qDossie=/);

  await page.getByRole('navigation', { name: 'Trilha de navegação' }).getByRole('link', { name: 'Avulsos' }).click();
  await expect(page).not.toHaveURL(/[?&](dossie|qDossie)=/);
  await expect(busca).toHaveValue(nome);
  await expect(page.locator('tbody').getByRole('link', { name: nome }).first()).toBeVisible();
});

test('no celular vira cartões, e o menu da linha cabe na tela', async () => {
  await page.setViewportSize({ width: 375, height: 667 });
  for (const rota of [ABA, '/documents?view=avulsos', '/documents?view=avulsos&avulsos=dossies']) {
    await page.goto(rota);
    const cartao = page.locator('tbody').getByRole('row').first();
    await expect(cartao).toBeVisible();
    await expect(page.getByRole('columnheader')).toHaveCount(0);
    expect(await measureOverflow(page)).toBeNull();

    await cartao.getByRole('button', { name: /^Ações de / }).click();
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('menuitem', { name: 'Abrir' })).toBeFocused();
    await expect(page.getByRole('menuitem', { name: /Mover|Renovar/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('GED: o avulso sem Classe oferece Classificar, e cancelar devolve o foco', async () => {
  // Pelo nome: numa lista longa, ele pode não estar na primeira página.
  const { data } = await pedirPelaSessao<PaginatedResult<DocumentDto>>(
    context,
    `${apiUrl}/documents?departamentoId=${await departamentoDaSessao(context)}&semDossie=true&limit=100`,
    { method: 'GET' },
  );
  const avulso = data.find(({ classeId, acoes }) => classeId === null && acoes.includes('CLASSIFICAR'));
  if (!avulso) throw new Error('Este e2e precisa de um avulso sem Classe no departamento.');
  await page.goto(`/documents?view=avulsos&q=${encodeURIComponent(avulso.nome)}`);
  const botao = page.getByRole('button', { name: `Classificar: ${avulso.nome}`, exact: true }).first();
  await botao.click();
  const janela = page.getByRole('dialog', { name: 'Classificar documento' });
  await expect(janela.getByRole('button', { name: 'Classificar' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(janela).toBeHidden();
  await expect(botao).toBeFocused();
});

test('RED: sem Fase nem Classificar, e Categoria não muda de uma página para outra', async () => {
  await passarAoModo(context, modo, MODO_USO.RED);
  await page.goto(ABA);
  await valor('Total');
  await expect(page.locator('tbody').getByRole('row').first()).toBeVisible();
  const colunas = () => page.getByRole('columnheader').allInnerTexts();
  const primeira = (await colunas()).map((nome) => nome.toLowerCase());
  expect(primeira).toContain('situação');
  expect(primeira).not.toContain('fase');
  expect(primeira).not.toContain('classe');
  await expect(page.getByRole('button', { name: 'Fase' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Classificar: / })).toHaveCount(0);

  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
  expect((await colunas()).map((nome) => nome.toLowerCase())).toEqual(primeira);
});
