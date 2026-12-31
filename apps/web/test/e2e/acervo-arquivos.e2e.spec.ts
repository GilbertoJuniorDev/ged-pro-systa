import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO } from '@ged/types';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { passarAoModo } from './support/visual-check';
import { measureOverflow } from './support/visual-layout';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Arquivos e Dossiês com cliques reais: as duas listas de Arquivos são a mesma, os indicadores
 * dizem o total da lista que abrem, e abrir um Arquivo leva para dentro dele no Acervo. Um Arquivo
 * vazio é encerrado e reaberto; nada mais é gravado. Precisa, no departamento (`E2E_DEPARTMENT`),
 * de um Arquivo com Dossiês e local, e de outro sem Dossiês.
 */

test.describe.configure({ mode: 'serial' });

const TELAS = ['/documents/arquivos', '/documents'] as const;
const DOSSIES = '/documents?view=dossies';

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;

const indicador = (nome: string): Locator =>
  page.getByRole('region', { name: /^Indicadores dos/ }).getByRole('link', { name: new RegExp(`^${nome}`) });

/** Número do indicador, depois de carregado. */
async function valor(nome: string): Promise<number> {
  await expect(indicador(nome)).toHaveText(/\d/);
  return Number(/[\d.]+/.exec(await indicador(nome).innerText())?.[0].replace('.', ''));
}

/** Total que a própria lista diz, na paginação; zero quando ela está vazia. */
async function totalDaLista(): Promise<number> {
  const pagina = page.getByText(/^\d+ (arquivos?|dossiês?) · Página/);
  await expect(pagina.or(page.getByText(/^Nenhum (arquivo|dossiê)/)).first()).toBeVisible();
  return (await pagina.count()) === 0 ? 0 : Number.parseInt(await pagina.innerText(), 10);
}

const linhas = (): Locator => page.locator('tbody').getByRole('row');
const comDossies = (): Locator => linhas().filter({ hasNot: page.getByRole('cell', { name: '0', exact: true }) }).first();
const vazio = (): Locator => linhas().filter({ has: page.getByRole('cell', { name: '0', exact: true }) }).first();
const menuDe = (linha: Locator): Locator => linha.getByRole('button', { name: /^Ações de / });
const trilha = (): Locator => page.getByRole('navigation', { name: 'Trilha de navegação' });

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  modo = createModeSwitcher(await connectApi(context.request), ORIGINAL_MODE_FILE);
  await modo.restore();
  await passarAoModo(context, modo, MODO_USO.GED);
});

test.afterAll(async () => {
  await modo?.restore();
  await context?.close();
});

test('a tela Arquivos e o Acervo mostram as mesmas colunas, filtros, totais e linhas', async () => {
  test.setTimeout(90_000);
  const vistas: unknown[] = [];
  for (const tela of TELAS) {
    await page.goto(tela);
    await expect(linhas().first()).toBeVisible();
    vistas.push({
      colunas: await page.getByRole('columnheader').allInnerTexts(),
      filtros: await page.getByRole('group', { name: 'Filtros' }).locator('label').allInnerTexts(),
      totais: await Promise.all(['Total', 'Abertos', 'Encerrados', 'Confidenciais'].map(valor)),
      nomes: await linhas().getByRole('link').allInnerTexts(),
    });
  }
  expect(vistas[0]).toEqual(vistas[1]);
});

for (const [tela, indicadores] of [
  [TELAS[0], ['Total', 'Abertos', 'Encerrados', 'Confidenciais']],
  [`${TELAS[1]}?conf=RESTRITO`, ['Total', 'Abertos', 'Encerrados', 'Confidenciais']],
  [DOSSIES, ['Total', 'Abertos', 'Encerrados']],
] as const) {
  test(`cada indicador abre uma lista com o total que ele diz: ${tela}`, async () => {
    test.setTimeout(90_000);
    for (const nome of indicadores) {
      await page.goto(tela);
      const esperado = await valor(nome);
      await indicador(nome).click();
      await expect(indicador(nome)).toHaveAttribute('aria-current', 'true');
      await expect.poll(totalDaLista).toBe(esperado);
    }
  });
}

test('filtra por local, com os sublocais, e o filtro sobrevive à recarga', async () => {
  await page.goto(TELAS[0]);
  const filtro = page.getByRole('button', { name: 'Localização', exact: true });
  await filtro.click();
  const predio = page.getByRole('option').nth(1);
  const nome = (await predio.innerText()).trim();
  await predio.click();
  await expect(page).toHaveURL(/[?&]local=/);
  await page.reload();
  await expect(filtro).toContainText(nome);
  await expect(linhas().first()).toBeVisible();
  for (const linha of await linhas().all()) await expect(linha).toContainText(nome);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page).not.toHaveURL(/local=/);
});

test('abrir um Arquivo leva ao Acervo dentro dele, daí ao Dossiê, e a trilha volta', async () => {
  await page.goto(`${TELAS[0]}?status=ABERTO`);
  const link = comDossies().getByRole('link').first();
  const nome = (await link.innerText()).trim();
  await link.click();
  await expect(page).toHaveURL(/\/documents\?(.*&)?arquivo=[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { level: 2 })).toContainText(nome);
  const dados = page.getByRole('region', { name: 'Dados do arquivo' });
  const quantos = Number(await dados.locator('dt', { hasText: 'Dossiês' }).locator('+ dd').innerText());
  expect(await totalDaLista()).toBe(quantos);

  const dossie = linhas().getByRole('link').first();
  const nomeDoDossie = (await dossie.innerText()).trim();
  await dossie.click();
  await expect(page).toHaveURL(/[?&]dossie=/);
  await expect(trilha().getByRole('listitem')).toHaveText(['Acervo', 'Arquivos', new RegExp(`${nome}$`), nomeDoDossie]);
  await trilha().getByRole('link', { name: nome }).click();
  await expect(dados).toBeVisible();
  await trilha().getByRole('link', { name: 'Arquivos' }).click();
  await expect(page).toHaveURL(/\/documents\?status=ABERTO$/);
});

test('o endereço antigo do detalhe abre o Arquivo no Acervo', async () => {
  await page.goto(TELAS[0]);
  const href = await comDossies().getByRole('link').first().getAttribute('href');
  const id = new URL(href ?? '', 'http://ged.local').searchParams.get('arquivo');
  await page.goto(`/documents/arquivos/${id}`);
  await expect(page).toHaveURL(new RegExp(`/documents\\?arquivo=${id}$`));
  await expect(page.getByRole('region', { name: 'Dados do arquivo' })).toBeVisible();

  await page.goto('/documents/arquivos/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('Arquivo não encontrado.')).toBeVisible({ timeout: 20_000 });
});

test('Remover explica por que está desabilitado num Arquivo com Dossiês', async () => {
  for (const tela of TELAS) {
    await page.goto(tela);
    await menuDe(comDossies()).click();
    const remover = page.getByRole('menuitem', { name: 'Remover' });
    await expect(remover).toHaveAttribute('aria-disabled', 'true');
    // O motivo aparece sob o nome, e é a descrição do botão, não parte do nome dele.
    await expect(remover).toHaveAccessibleDescription(/Este Arquivo tem Dossiês/);
    await expect(page.getByRole('menu').getByText(/Este Arquivo tem Dossiês/)).toBeVisible();
    await remover.click({ force: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await menuDe(vazio()).click();
    await remover.click();
    await expect(page.getByRole('dialog', { name: 'Remover arquivo?' })).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('encerrar e reabrir dentro do Arquivo mudam o Status e os totais', async () => {
  test.setTimeout(90_000);
  await page.goto(TELAS[0]);
  const abertos = await valor('Abertos');
  const encerrados = await valor('Encerrados');
  await vazio().getByRole('link').first().click();
  const dados = page.getByRole('region', { name: 'Dados do arquivo' });
  await expect(dados).toBeVisible();
  const endereco = page.url();

  await menuDe(dados).click();
  await page.getByRole('menuitem', { name: 'Encerrar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Encerrar' }).click();
  try {
    await expect(dados).toContainText('Encerrado');
    await page.goto(TELAS[0]);
    expect([await valor('Abertos'), await valor('Encerrados')]).toEqual([abertos - 1, encerrados + 1]);
  } finally {
    await page.goto(endereco);
    await menuDe(dados).click();
    await page.getByRole('menuitem', { name: 'Reabrir' }).click();
    await page.getByLabel('Motivo da reabertura').fill('Teste automatizado');
    await page.getByRole('dialog').getByRole('button', { name: 'Reabrir' }).click();
  }
  await expect(dados.getByText('Aberto', { exact: true })).toBeVisible();
  await page.goto(TELAS[0]);
  expect([await valor('Abertos'), await valor('Encerrados')]).toEqual([abertos, encerrados]);
});

test('Dossiês filtram por Arquivo e mostram a Classe no GED, mas não no RED sem Categoria', async () => {
  test.setTimeout(90_000);
  await page.goto(DOSSIES);
  const total = await totalDaLista();
  const filtro = page.getByRole('button', { name: 'Arquivo', exact: true });
  const doArquivo = linhas().getByRole('link').and(page.locator('[href*="arquivo="]')).first();
  const nome = (await doArquivo.innerText()).trim();
  await filtro.click();
  await page.getByRole('option', { name: nome }).click();
  await expect(page).toHaveURL(/filtroArquivo=/);
  await expect.poll(totalDaLista).toBeLessThan(total);
  expect(await valor('Total')).toBe(await totalDaLista());
  for (const linha of await linhas().all()) await expect(linha).toContainText(nome);
  await page.reload();
  await expect(filtro).toContainText(nome);

  const colunas = async () => (await page.getByRole('columnheader').allInnerTexts()).map((c) => c.toLowerCase());
  await expect(linhas().first()).toBeVisible();
  expect(await colunas()).toContain('classe');
  await passarAoModo(context, modo, MODO_USO.RED);
  await page.goto(DOSSIES);
  await expect(linhas().first()).toBeVisible();
  expect(await colunas()).not.toContain('classe');
  await passarAoModo(context, modo, MODO_USO.GED);
});

test('no celular as listas viram cartões, e o menu da linha cabe na tela', async () => {
  test.setTimeout(90_000);
  await page.goto(TELAS[0]);
  const arquivo = await comDossies().getByRole('link').first().getAttribute('href');
  await page.setViewportSize({ width: 375, height: 667 });
  for (const rota of [...TELAS, DOSSIES, arquivo ?? '']) {
    await page.goto(rota);
    const cartao = linhas().first();
    await expect(cartao).toBeVisible();
    await expect(page.getByRole('columnheader')).toHaveCount(0);
    expect(await measureOverflow(page), rota).toBeNull();
    await menuDe(cartao).click();
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('menuitem', { name: 'Abrir' })).toBeFocused();
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 1280, height: 800 });
});
