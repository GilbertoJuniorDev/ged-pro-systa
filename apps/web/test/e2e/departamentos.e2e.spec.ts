import { mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { ADMIN_EMAIL, ADMIN_PASSWORD, hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { connectApi } from './support/visual-api';
import { VISUAL_OUT_DIR } from './support/visual-state';

/**
 * Ícone e cor do departamento com clique real: cadastro, Tarja, seleção com busca, entrada direta
 * no último departamento usado e a pergunta ao inativar. Cria departamentos com o prefixo abaixo
 * e os apaga no fim (e no começo, se uma execução anterior foi interrompida). Faz 3 logins.
 */

test.describe.configure({ mode: 'serial' });

const PREFIXO = 'Teste e2e';
const NOVO = `${PREFIXO} Transportes e Logística`;
const LARGURAS = [375, 768, 1024, 1440] as const;

let context: BrowserContext;
let page: Page;
let apiUrl = '';

interface Departamento {
  readonly id: string;
  readonly nome: string;
}

async function api<T>(method: string, rota: string, data?: unknown): Promise<T> {
  const sessao = (await (await context.request.get('/api/auth/session')).json()) as { user: { accessToken: string } };
  const resposta = await context.request.fetch(apiUrl + rota, {
    method,
    headers: { authorization: `Bearer ${sessao.user.accessToken}` },
    data,
  });
  if (!resposta.ok()) throw new Error(`${method} ${rota}: ${resposta.status()} ${await resposta.text()}`);
  return (resposta.status() === 204 ? undefined : ((await resposta.json()) as { data: T }).data) as T;
}

async function limpar(): Promise<void> {
  const todos = await api<readonly Departamento[]>('GET', '/departments');
  for (const { id } of todos.filter(({ nome }) => nome.startsWith(PREFIXO))) await api('DELETE', `/departments/${id}`);
}

const tarja = () => page.getByRole('region', { name: 'Departamento ativo' });
const cartoes = () => page.getByRole('list', { name: 'Departamentos' }).getByRole('button');
const linha = () => page.getByRole('row').filter({ hasText: NOVO });

async function entrar(): Promise<void> {
  await context.clearCookies(); // o último departamento fica no navegador, não na sessão
  await page.goto('/login');
  await page.fill('[data-testid="email"]', ADMIN_EMAIL);
  await page.fill('[data-testid="password"]', ADMIN_PASSWORD);
  await page.click('[data-testid="submit"]');
}

async function abrirEdicao(): Promise<Locator> {
  await linha().getByRole('button', { name: /^Ações de / }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  return page.getByRole('dialog', { name: 'Editar Departamento' });
}

/** Contraste e largura de um trecho aberto, nas quatro larguras e nos dois Temas, com os prints. */
async function medir(seletor: string, nome: string): Promise<void> {
  mkdirSync(VISUAL_OUT_DIR, { recursive: true });
  await page.addStyleTag({
    content: `nextjs-portal, [data-sonner-toaster] { display: none !important; }
      *, *::before, *::after { transition: none !important; animation-duration: 0s !important; }`,
  });
  const antes = page.viewportSize();
  for (const width of LARGURAS) {
    await page.setViewportSize({ width, height: width < 768 ? 667 : 800 });
    for (const tema of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(t);
      }, tema);
      const caso = `${nome}--${width}--${tema}`;
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sobra, caso).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).include(seletor).analyze();
      expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), caso).toEqual([]);
      await page.screenshot({ path: path.join(VISUAL_OUT_DIR, `departamentos-${caso}.png`) });
    }
  }
  if (antes) await page.setViewportSize(antes);
}

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultNavigationTimeout(120_000);
  context.setDefaultTimeout(15_000);
  page = await context.newPage();
  await loginAsAdmin(page);
  apiUrl = (await connectApi(context.request)).url;
  await limpar();
});

test.afterAll(async () => {
  if (apiUrl) await limpar();
  await context?.close();
});

test('cadastra com ícone buscado, cor e prévia, e a Tarja já oferece', async () => {
  test.setTimeout(180_000);
  await page.goto('/admin/departamentos');
  await page.getByRole('button', { name: 'Novo Departamento' }).click();
  const janela = page.getByRole('dialog', { name: 'Novo Departamento' });
  await janela.getByLabel('Nome').fill(NOVO);
  await janela.getByLabel('Sigla').fill('e2elog');

  const busca = janela.getByLabel('Buscar ícone…');
  await busca.fill('logistica');
  await busca.press('Enter');
  await expect(janela).toBeVisible(); // não enviou
  await janela.getByRole('radio', { name: 'Caminhão' }).click();
  await janela.getByRole('radio', { name: 'Âmbar' }).click();
  await expect(janela.getByRole('group', { name: 'Prévia' })).toContainText('Caminhão, Âmbar');

  // Setas percorrem as cores, como em todo grupo de opções.
  await page.keyboard.press('ArrowRight');
  await expect(janela.getByRole('radio', { name: 'Vermelho' })).toBeChecked();
  await page.keyboard.press('ArrowLeft');

  await busca.fill('');
  await medir('[data-dialog-panel]', 'cadastro');
  await janela.getByRole('radio', { name: 'Âmbar' }).scrollIntoViewIfNeeded();
  await medir('[data-dialog-panel]', 'cadastro-cor');
  for (const alvo of [janela.getByRole('radio', { name: 'Neutro' }), janela.getByRole('radio', { name: 'Neutra' })]) {
    const caixa = await alvo.boundingBox();
    expect(Math.min(caixa?.width ?? 0, caixa?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }

  await janela.getByRole('button', { name: 'Criar Departamento' }).click();
  await expect(janela).toHaveCount(0);
  await expect(linha()).toContainText('E2ELOG');
  await expect(linha().locator('[data-icone="caminhao"][data-cor="ambar"]')).toBeVisible();

  await tarja().getByRole('button', { name: 'Trocar departamento' }).click();
  const opcao = page.getByRole('button', { name: NOVO, exact: true });
  await expect(opcao.locator('[data-icone="caminhao"]')).toBeVisible();
  await medir('[popover]:popover-open', 'tarja');
  await opcao.click();
  await expect(tarja()).toContainText(NOVO);
  await expect(tarja().locator('[data-icone="caminhao"][data-cor="ambar"]')).toBeVisible();
});

test('o próximo login entra direto no último departamento usado', async () => {
  test.setTimeout(90_000);
  await entrar();
  await expect(tarja()).toContainText(NOVO, { timeout: 30_000 });
  await expect(page).toHaveURL((url) => url.pathname === '/');
});

test('a seleção mostra ícone, nome e sigla, e busca com mais de 8 departamentos', async () => {
  test.setTimeout(180_000);
  await page.goto('/selecionar-departamento');
  await expect(cartoes().first()).toBeVisible();
  await medir('main', 'selecao');

  const cores = ['violeta', 'azul', 'ciano', 'verde', 'oliva', 'vermelho', 'magenta', null];
  const icones = ['moedas', 'pessoas', 'balanca', 'computador', 'folha', 'estetoscopio', 'megafone', null];
  for (const [i, cor] of cores.entries()) {
    await api('POST', '/departments', { nome: `${PREFIXO} Setor ${i + 1}`, sigla: `E2E${i + 1}`, cor, icone: icones[i] });
  }
  // A sessão relê os departamentos ao ser atualizada, como faz o próprio cadastro.
  const { csrfToken } = (await (await context.request.get('/api/auth/csrf')).json()) as { csrfToken: string };
  await context.request.post('/api/auth/session', { data: { csrfToken, data: {} } });
  await page.goto('/selecionar-departamento');

  const total = await cartoes().count();
  expect(total).toBeGreaterThan(8);
  await medir('main', 'selecao-busca');
  const busca = page.getByLabel('Buscar departamento…');
  await busca.fill('LOGISTICA');
  await expect(cartoes()).toHaveCount(1);
  await busca.fill('nada disso');
  await expect(page.getByText('Nenhum departamento encontrado')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(cartoes()).toHaveCount(total);

  await busca.fill('e2e3');
  await page.getByRole('button', { name: `${PREFIXO} Setor 3`, exact: true }).click();
  await expect(tarja()).toContainText(`${PREFIXO} Setor 3`, { timeout: 30_000 });
});

test('inativar pergunta antes, e o login não volta a um departamento inativo', async () => {
  test.setTimeout(180_000);
  // Passa a ser o último usado, e o que está aberto.
  await tarja().getByRole('button', { name: 'Trocar departamento' }).click();
  await page.getByRole('button', { name: NOVO, exact: true }).click();
  await expect(tarja()).toContainText(NOVO);
  await page.goto('/admin/departamentos');

  const janela = await abrirEdicao();
  await expect(janela.getByRole('radio', { name: 'Caminhão' })).toBeChecked();
  await janela.getByLabel('Departamento ativo').click();
  await janela.getByRole('button', { name: 'Salvar' }).click();
  const pergunta = page.getByRole('dialog', { name: 'Inativar departamento?' });
  await expect(pergunta).toContainText('nenhum documento');
  await expect(pergunta).toContainText('seu Departamento ativo');
  await medir('dialog:last-of-type [data-dialog-panel]', 'inativar');

  await page.keyboard.press('Escape');
  await expect(pergunta).toHaveCount(0);
  await expect(janela.getByLabel('Departamento ativo')).not.toBeChecked();
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await pergunta.getByRole('button', { name: 'Inativar' }).click();

  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 30_000 });
  await expect(cartoes().first()).toBeVisible();
  await expect(page.getByRole('button', { name: NOVO, exact: true })).toHaveCount(0);

  await entrar();
  await expect(page).toHaveURL(/\/selecionar-departamento$/, { timeout: 30_000 });
  await expect(cartoes().first()).toBeVisible();
});
