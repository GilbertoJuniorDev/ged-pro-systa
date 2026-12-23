import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { MODO_USO, type ArquivoDto, type DossieDto, type PaginatedResult } from '@ged/types';

import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { refreshSession } from './support/visual-check';
import { createModeSwitcher, type ModeSwitcher } from './support/visual-mode';
import { ORIGINAL_MODE_FILE } from './support/visual-state';

/**
 * Criar um Arquivo e um Dossiê dentro dele, com clique real e gravação de verdade: a prévia do
 * código é o começo do código que a API gera. No fim, os dois são removidos. Precisa de uma Classe
 * com Temporalidade no departamento da sessão. As janelas em si: `janelas-acervo.e2e.spec.ts`.
 */

test.describe.configure({ mode: 'serial' });

const MARCA = `Formulário e2e ${Date.now()}`;
const DOSSIE = `${MARCA} dossiê`;

let context: BrowserContext;
let page: Page;
let modo: ModeSwitcher | undefined;
let apiUrl = '';

const janela = (nome: string | RegExp): Locator => page.getByRole('dialog', { name: nome });

async function escolher(campo: Locator, opcao: string | RegExp): Promise<void> {
  await campo.click();
  await page.locator('[popover]:popover-open').getByRole('option', { name: opcao }).first().click();
}

async function pedir<T>(metodo: 'GET' | 'DELETE', caminho: string): Promise<T | undefined> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as {
    user?: { accessToken?: string };
  };
  const resposta = await fetch(apiUrl + caminho, {
    method: metodo,
    headers: { authorization: `Bearer ${sessao.user?.accessToken ?? ''}` },
  });
  if (!resposta.ok) throw new Error(`${metodo} ${caminho}: ${resposta.status}`);
  return resposta.status === 204 ? undefined : ((await resposta.json()) as { data: T }).data;
}

/** Os criados por esta execução. */
async function criados(): Promise<{ arquivos: readonly ArquivoDto[]; dossies: readonly DossieDto[] }> {
  const busca = `?search=${encodeURIComponent(MARCA)}`;
  const [arquivos, dossies] = await Promise.all([
    pedir<PaginatedResult<ArquivoDto>>('GET', `/arquivos${busca}`),
    pedir<PaginatedResult<DossieDto>>('GET', `/dossies${busca}`),
  ]);
  return { arquivos: arquivos?.data ?? [], dossies: dossies?.data ?? [] };
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  context.setDefaultTimeout(15_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  const api = await connectApi(context.request);
  apiUrl = api.url;
  modo = createModeSwitcher(api, ORIGINAL_MODE_FILE);
  await modo.restore();
  await modo.ensure(MODO_USO.GED);
  await refreshSession(context, MODO_USO.GED);
});

test.afterAll(async () => {
  try {
    if (apiUrl) {
      const { arquivos, dossies } = await criados();
      for (const { id } of dossies) await pedir('DELETE', `/dossies/${id}`);
      for (const { id } of arquivos) await pedir('DELETE', `/arquivos/${id}`);
    }
  } finally {
    await modo?.restore();
    await context?.close();
  }
});

test('cria um Arquivo digital com o código que a prévia começou', async () => {
  test.setTimeout(150_000);
  await page.goto('/documents/arquivos');
  await page.getByRole('button', { name: 'Novo Arquivo' }).click();
  const novo = janela('Novo Arquivo');
  const previa = novo.getByText(/^[A-Z0-9]+-\d{4}-…$/);
  await expect(previa).toBeVisible();
  const prefixo = (await previa.innerText()).replace('…', '');

  await novo.getByLabel(/^Nome/).fill(MARCA);
  await escolher(novo.getByLabel('Suporte'), 'Digital');
  await expect(novo.getByLabel('Localização física')).toHaveCount(0);
  await novo.getByRole('button', { name: 'Criar Arquivo' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const [arquivo] = (await criados()).arquivos;
  expect(arquivo?.codigo.startsWith(prefixo)).toBe(true);
  expect(arquivo?.codigo.slice(prefixo.length)).toMatch(/^\d{3,}$/);
  expect(arquivo).toMatchObject({ suporte: 'DIGITAL', enderecamentoId: null });
});

test('vincula um Dossiê a ele, vendo a Temporalidade da Classe', async () => {
  test.setTimeout(150_000);
  const [arquivo] = (await criados()).arquivos;
  await page.goto(`/documents?arquivo=${arquivo?.id ?? ''}`);
  await page.getByRole('button', { name: 'Vincular dossiê' }).click();
  const novo = janela('Novo Dossiê');
  await expect(novo.getByLabel('Arquivo', { exact: true })).toHaveText(`${arquivo?.codigo ?? ''} — ${MARCA}`);
  await novo.getByLabel(/^Nome/).fill(DOSSIE);
  await escolher(novo.getByLabel('Classe', { exact: true }), /^010\.1/);
  await expect(novo.getByText('Temporalidade da Classe')).toBeVisible();
  await expect(novo.getByText('Fase Intermediária:')).toBeVisible();
  await novo.getByRole('button', { name: 'Criar Dossiê' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: DOSSIE }).first()).toBeVisible();
});

test('edita o Arquivo e o Dossiê sem mudar o departamento deles', async () => {
  test.setTimeout(150_000);
  const antes = await criados();
  await page.getByRole('button', { name: `Ações de ${DOSSIE}` }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await escolher(janela('Editar Dossiê').getByLabel('Arquivo', { exact: true }), /avulso/);
  await janela('Editar Dossiê').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: `Ações de ${MARCA}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await janela(/^Editar Arquivo/).getByLabel('Descrição').fill('Alterada pelo teste');
  await janela(/^Editar Arquivo/).getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const depois = await criados();
  expect(depois.dossies[0]).toMatchObject({ arquivoId: null, departamentoId: antes.dossies[0]?.departamentoId });
  expect(depois.arquivos[0]).toMatchObject({
    codigo: antes.arquivos[0]?.codigo,
    departamentoId: antes.arquivos[0]?.departamentoId,
    descricao: 'Alterada pelo teste',
  });
});
