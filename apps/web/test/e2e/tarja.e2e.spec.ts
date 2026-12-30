import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import type { DepartmentListItemDto } from '@ged/types';

import { pedirPelaSessao } from './support/api';
import { hasAdminCredentials, loginAsAdmin, MISSING_CREDENTIALS_REASON } from './support/login';
import { medir } from './support/medir';
import { connectApi } from './support/visual-api';

/**
 * Troca do Departamento ativo pela Tarja, com clique, toque fora e teclado reais. Precisa de pelo
 * menos dois departamentos ativos na instância. O teste da busca cadastra departamentos e os remove no fim;
 * os demais só mudam a sessão deste teste.
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let nomes: string[] = [];

const tarja = () => page.getByRole('region', { name: 'Departamento ativo' });
const botao = () => tarja().getByRole('button', { name: 'Trocar departamento' });
const opcoes = () => page.getByRole('list', { name: 'Departamentos' });
const opcao = (nome: string) => opcoes().getByRole('button', { name: nome, exact: true });
const dialogo = () => page.getByRole('dialog', { name: 'Descartar alterações?' });

async function trocarPara(nome: string): Promise<void> {
  await botao().click();
  await opcao(nome).click();
}

/** Primeiro e segundo departamentos, na ordem da lista. */
function dois(): readonly [string, string] {
  const [a, b] = nomes;
  if (!a || !b) throw new Error('A instância precisa de pelo menos dois departamentos ativos.');
  return [a, b];
}

async function garantir(nome: string): Promise<void> {
  if ((await opcaoAtiva()) !== nome) await trocarPara(nome);
  await expect(tarja()).toContainText(nome);
}

async function opcaoAtiva(): Promise<string> {
  await botao().click();
  const ativa = (await opcoes().locator('[aria-current="true"]').innerText()).trim();
  await page.keyboard.press('Escape');
  return ativa;
}

const dentroDaTela = (alvo: Locator, width: number) =>
  expect
    .poll(async () => {
      const caixa = await alvo.boundingBox();
      return caixa !== null && caixa.x >= 0 && caixa.x + caixa.width <= width;
    })
    .toBe(true);

test.beforeAll(async ({ browser }) => {
  test.skip(!hasAdminCredentials, MISSING_CREDENTIALS_REASON);
  test.setTimeout(180_000); // a primeira visita a cada rota compila no servidor de desenvolvimento
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  await loginAsAdmin(page);
  await page.goto('/documents?view=documentos');
  await botao().click();
  nomes = (await opcoes().getByRole('button').allInnerTexts()).map((nome) => nome.trim());
  await page.keyboard.press('Escape');
  await expect(opcoes()).toBeHidden();
});

test.afterAll(async () => {
  await context?.close();
});

test('mostra o departamento e o Modo de uso em todas as áreas internas', async () => {
  test.setTimeout(120_000);
  await garantir(dois()[0]); // E2E_DEPARTMENT pode ter entrado em outro
  for (const path of ['/', '/documents', '/documents/upload', '/documents/lixeira', '/admin/users', '/sobre']) {
    await page.goto(path);
    await expect(tarja()).toContainText(/Modo (RED|GED)/);
    await expect(tarja()).toContainText(dois()[0]);
  }
});

test('trocar atualiza a lista e larga página, busca e filtros do departamento anterior', async () => {
  const [a, b] = dois();
  await garantir(a);

  const consultas: URLSearchParams[] = [];
  page.on('request', (req) => {
    const { pathname, searchParams } = new URL(req.url());
    if (pathname === '/documents' && searchParams.has('departamentoId')) consultas.push(searchParams);
  });
  // A consulta do departamento anterior sai antes da troca, para não se misturar às do novo.
  const anterior = page.waitForResponse((res) => new URL(res.url()).searchParams.get('search') === 'nota');
  await page.goto('/documents?view=documentos&page=2&q=nota&depto=00000000-0000-4000-8000-000000000000');
  await anterior;
  consultas.length = 0;
  await trocarPara(b);

  await expect(tarja()).toContainText(b);
  await expect(page).toHaveURL(/\/documents\?view=documentos$/);
  await expect(page.getByPlaceholder('Buscar por nome, código…')).toHaveValue('');
  const linhas = page.getByRole('main').locator('tbody tr');
  await expect(linhas.first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Nenhuma consulta do novo departamento leva a página ou a busca do anterior.
  expect(consultas.map((c) => [c.get('page'), c.get('search')])).toEqual([['1', null]]);
  await expect(page.getByRole('main').locator('tbody').getByText(a, { exact: true })).toHaveCount(0);

  // A escolha vale para as outras telas e sobrevive à recarga.
  await page.goto('/documents/lixeira');
  await expect(tarja()).toContainText(b);
  await page.reload();
  await expect(tarja()).toContainText(b);
});

test('no formulário preenchido, pergunta antes de descartar', async () => {
  const [a, b] = dois();
  await page.goto('/documents/upload');
  await garantir(a);
  const campo = page.getByLabel(/^Nome/);
  await campo.fill('Contrato digitado');

  await trocarPara(b);
  await expect(dialogo()).toBeVisible();
  await dialogo().getByRole('button', { name: 'Continuar editando' }).click();
  await expect(dialogo()).toBeHidden();
  await expect(campo).toHaveValue('Contrato digitado');
  await expect(tarja()).toContainText(a);

  await trocarPara(b);
  await dialogo().getByRole('button', { name: 'Descartar e trocar' }).click();
  await expect(tarja()).toContainText(b);
  await expect(campo).toHaveValue('');
  await expect(page.getByRole('main').getByText(b, { exact: true })).toBeVisible();
});

test('em Configurações, trocar não mexe na tela', async () => {
  const [a, b] = dois();
  await page.goto('/admin/users');
  await garantir(a);
  await page.evaluate(() => document.querySelector('main')?.setAttribute('data-marca', 'mesma'));
  await trocarPara(b);
  await expect(tarja()).toContainText(b);
  await expect(page.locator('main[data-marca="mesma"]')).toBeVisible();
});

test('a lista fecha por Esc, toque fora e Tab, e abre pelo teclado', async () => {
  await page.goto('/sobre');
  await botao().click();
  await expect(opcoes()).toBeVisible();
  await page.mouse.click(640, 700);
  await expect(opcoes()).toBeHidden();

  await botao().focus();
  await page.keyboard.press('Enter');
  await expect(opcoes()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(opcoes().getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opcoes()).toBeHidden();
  await expect(botao()).toBeFocused();
});

test('cabe de 375 a 1440 px com o nome mais comprido, e os alvos têm 44 px', async () => {
  await page.goto('/sobre');
  const maior = [...nomes].sort((x, y) => y.length - x.length)[0] ?? '';
  await garantir(maior);

  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(tarja().getByText(maior, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(tarja().getByText(/^Modo (RED|GED)$/)).toBeInViewport({ ratio: 1 });
    await dentroDaTela(botao(), width);
    // Da esquerda para a direita: ícone, rótulo em cima do nome, modo e botão.
    const [icone, rotulo, nome, modo, troca] = await Promise.all(
      [
        tarja().locator('svg').first(),
        tarja().getByText('Departamento', { exact: true }),
        tarja().getByText(maior, { exact: true }),
        tarja().getByText(/^Modo (RED|GED)$/),
        botao(),
      ].map((alvo) => alvo.boundingBox()),
    );
    if (!icone || !rotulo || !nome || !modo || !troca) throw new Error('Falta uma parte da Tarja.');
    expect(icone.x + icone.width).toBeLessThanOrEqual(nome.x);
    expect(rotulo.x).toBe(nome.x);
    expect(rotulo.y + rotulo.height).toBeLessThanOrEqual(nome.y + 1);
    expect(nome.x).toBeLessThan(modo.x);
    expect(modo.x + modo.width).toBeLessThanOrEqual(troca.x);
    const alvo = await botao().boundingBox();
    expect(Math.min(alvo?.width ?? 0, alvo?.height ?? 0)).toBeGreaterThanOrEqual(44);

    await botao().click();
    await dentroDaTela(opcoes(), width);
    await page.keyboard.press('Escape');
    const sobra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sobra, `${width} px`).toBe(0);
  }
});

test('com mais de 8 departamentos, busca por nome e sigla como na seleção, também pelo teclado', async () => {
  test.setTimeout(240_000);
  const PREFIXO = 'E2E Tarja';
  const { url } = await connectApi(context.request);
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    throw new Error(`Este teste cadastra departamentos e só roda contra uma API local; esta é ${url}.`);
  }
  const api = <T>(method: string, rota: string, data?: unknown): Promise<T> =>
    pedirPelaSessao<T>(context, url + rota, { method, data });
  const limpar = async () => {
    const todos = await api<readonly DepartmentListItemDto[]>('GET', '/departments');
    for (const { id } of todos.filter(({ nome }) => nome.startsWith(PREFIXO))) await api('DELETE', `/departments/${id}`);
  };
  const campo = () => tarja().getByRole('textbox', { name: 'Buscar departamento…' });
  const abrir = async () => {
    await page.goto('/sobre');
    await botao().click();
    await expect(opcoes()).toBeVisible();
  };

  await limpar();
  try {
    const total = nomes.length;
    const nomesNovos = ['Patrimônio', 'Ouvidoria', 'Compras', 'Convênios', 'Almoxarifado', 'Protocolo', 'Tesouraria', 'Frota'];
    const novos = nomesNovos.slice(0, Math.max(9 - total, 1)).map((nome, i) => ({ nome: `${PREFIXO} ${nome}`, sigla: `ZQ${i}` }));
    // Com 8, sem busca; o nono a traz.
    for (const [i, novo] of novos.entries()) {
      if (total + i === 8) {
        await abrir();
        await expect(opcoes().getByRole('button')).toHaveCount(8);
        await expect(campo()).toHaveCount(0);
      }
      await api('POST', '/departments', novo);
    }

    await abrir();
    await expect(opcoes().getByRole('button')).toHaveCount(total + novos.length);
    await medir(page, 'section[aria-label="Departamento ativo"]', 'tarja-busca');
    // Tab leva ao campo, e dele à lista: sem acento, sem caixa e pela sigla.
    await botao().focus();
    await page.keyboard.press('Tab');
    await expect(campo()).toBeFocused();
    await page.keyboard.type('PATRIMONIO', { delay: 20 });
    await expect(opcoes().getByRole('button')).toHaveText([`${PREFIXO} Patrimônio`]);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('zq1', { delay: 20 });
    await expect(opcoes().getByRole('button')).toHaveText([`${PREFIXO} Ouvidoria`]);

    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('nada assim', { delay: 20 });
    await expect(tarja().getByRole('status')).toHaveText('Nenhum departamento encontrado para “nada assim”.');
    await medir(page, 'section[aria-label="Departamento ativo"]', 'tarja-busca-vazia');
    await tarja().getByRole('button', { name: 'Limpar busca' }).click();
    await expect(opcoes().getByRole('button')).toHaveCount(total + novos.length);

    // Esc fecha, devolve o foco e esquece a busca.
    await campo().fill('frota');
    await page.keyboard.press('Escape');
    await expect(opcoes()).toBeHidden();
    await expect(botao()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(campo()).toHaveValue('');

    await page.keyboard.press('Tab');
    await page.keyboard.type('ouvidoria', { delay: 20 });
    await page.keyboard.press('Tab'); // o botão de limpar
    await page.keyboard.press('Tab');
    await expect(opcao(`${PREFIXO} Ouvidoria`)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tarja()).toContainText(`${PREFIXO} Ouvidoria`);
    await expect(botao()).toBeEnabled();
    await trocarPara(dois()[0]);
    await expect(tarja()).toContainText(dois()[0]);
  } finally {
    await limpar();
  }
});
